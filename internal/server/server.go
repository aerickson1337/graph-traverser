// Package server exposes the graph to the browser as a small JSON API.
package server

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// Config holds what the server needs besides the graph.
type Config struct {
	Assets       fs.FS
	GremlinURL   string
	ReadOnly     bool
	Limit        int // most vertices to load at once
	AllowedHosts []string
	Version      string
}

const (
	maxBody     = 4 << 20
	maxImport   = 256 << 20
	consoleRows = 1000
	searchRows  = 50
)

type server struct {
	Config
	db *graph.DB
}

// New returns the viewer's HTTP handler.
func New(db *graph.DB, cfg Config) http.Handler {
	s := &server{cfg, db}
	mux := http.NewServeMux()
	mux.Handle("GET /", http.FileServerFS(cfg.Assets))
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("ok\n")) })
	mux.HandleFunc("GET /api/info", s.info)
	mux.HandleFunc("GET /api/graph", s.load)
	mux.HandleFunc("GET /api/schema", s.schema)
	mux.HandleFunc("GET /api/export", s.export)
	mux.HandleFunc("POST /api/subgraph", s.subgraph)
	mux.HandleFunc("POST /api/search", s.search)
	mux.HandleFunc("POST /api/delete/preview", s.previewDelete)
	mux.HandleFunc("POST /api/vertex", s.writes(s.createVertex))
	mux.HandleFunc("POST /api/edge", s.writes(s.createEdge))
	mux.HandleFunc("POST /api/update", s.writes(s.update))
	mux.HandleFunc("POST /api/delete", s.writes(s.delete))
	mux.HandleFunc("POST /api/import", s.writes(s.importFile))
	// The console counts as a write: there is no telling what a script will do.
	mux.HandleFunc("POST /api/console", s.writes(s.console))
	return s.guard(http.NewCrossOriginProtection().Handler(mux))
}

// guard refuses requests that reach us under an unknown name. The viewer has no
// login, so without this any website could point its own domain at 127.0.0.1 and
// drive the graph through the visitor's browser (DNS rebinding).
func (s *server) guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !s.hostAllowed(r.Host) {
			fail(w, http.StatusForbidden, fmt.Errorf("host %q is not allowed: start graph-traverser with -allow-host to accept it", r.Host))
			return
		}
		h := w.Header()
		h.Set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Cache-Control", "no-cache")
		next.ServeHTTP(w, r)
	})
}

func (s *server) hostAllowed(hostport string) bool {
	host := hostport
	if h, _, err := net.SplitHostPort(hostport); err == nil {
		host = h
	}
	host = strings.ToLower(strings.TrimSuffix(strings.Trim(host, "[]"), "."))
	// IP addresses and names without a dot (localhost, Docker services) cannot
	// be registered by an outsider.
	if net.ParseIP(host) != nil || host != "" && !strings.Contains(host, ".") || strings.HasSuffix(host, ".localhost") {
		return true
	}
	for _, a := range s.AllowedHosts {
		if a == "*" || strings.EqualFold(a, host) {
			return true
		}
	}
	return false
}

func (s *server) writes(next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if s.ReadOnly {
			fail(w, http.StatusForbidden, errors.New("this viewer is read-only"))
			return
		}
		next(w, r)
	}
}

func send(w http.ResponseWriter, code int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(code)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		slog.Debug("could not send the answer", "err", err) // the browser went away
	}
}

func fail(w http.ResponseWriter, code int, err error) {
	send(w, code, map[string]any{"error": err.Error()})
}

// reply sends v, or the right status for err.
func reply(w http.ResponseWriter, v any, err error) {
	var conflict *graph.Conflict
	switch {
	case err == nil:
		send(w, http.StatusOK, v)
	case errors.As(err, &conflict):
		send(w, http.StatusConflict, map[string]any{"error": err.Error(), "keys": conflict.Keys, "current": conflict.Current})
	case errors.Is(err, graph.ErrNotFound):
		fail(w, http.StatusNotFound, err)
	case errors.Is(err, graph.ErrUnavailable):
		slog.Warn("gremlin server unreachable", "err", err)
		fail(w, http.StatusServiceUnavailable, err)
	default:
		fail(w, http.StatusUnprocessableEntity, err)
	}
}

func body(w http.ResponseWriter, r *http.Request, into any) bool {
	dec := json.NewDecoder(http.MaxBytesReader(w, r.Body, maxBody))
	dec.DisallowUnknownFields()
	if err := dec.Decode(into); err != nil {
		fail(w, http.StatusBadRequest, fmt.Errorf("bad request: %w", err))
		return false
	}
	return true
}

func decodeID(raw json.RawMessage) (any, error) {
	if len(raw) == 0 || string(raw) == "null" {
		return nil, nil
	}
	return graph.Decode(raw)
}

func decodeIDs(list []json.RawMessage) ([]any, error) {
	out := make([]any, 0, len(list))
	for _, raw := range list {
		id, err := decodeID(raw)
		if err != nil {
			return nil, err
		}
		if id == nil {
			return nil, errors.New("an id is missing")
		}
		out = append(out, id)
	}
	return out, nil
}

func (s *server) info(w http.ResponseWriter, r *http.Request) {
	shown := s.GremlinURL
	if u, err := url.Parse(shown); err == nil {
		u.User, u.RawQuery = nil, ""
		shown = u.String()
	}
	out := map[string]any{"url": shown, "readOnly": s.ReadOnly, "limit": s.Limit, "version": s.Version, "connected": true}
	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	tx, err := s.db.Transactions(ctx)
	if err != nil {
		out["connected"], out["error"] = false, err.Error()
	}
	out["transactions"] = tx
	send(w, http.StatusOK, out)
}

func (s *server) load(w http.ResponseWriter, r *http.Request) {
	snap, err := s.db.Load(r.Context(), s.Limit)
	s.sendTagged(w, r, snap, err)
}

// sendTagged lets a polling browser skip a body it already has.
func (s *server) sendTagged(w http.ResponseWriter, r *http.Request, v any, err error) {
	if err != nil {
		reply(w, nil, err)
		return
	}
	var buf bytes.Buffer
	if err := json.NewEncoder(&buf).Encode(v); err != nil {
		fail(w, http.StatusInternalServerError, err)
		return
	}
	sum := sha256.Sum256(buf.Bytes())
	w.Header().Set("ETag", `"`+hex.EncodeToString(sum[:16])+`"`)
	w.Header().Set("Content-Type", "application/json")
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(buf.Bytes()))
}

func (s *server) subgraph(w http.ResponseWriter, r *http.Request) {
	var in struct {
		IDs    []json.RawMessage `json:"ids"`
		Expand json.RawMessage   `json:"expand"`
	}
	if !body(w, r, &in) {
		return
	}
	ids, err := decodeIDs(in.IDs)
	if err != nil {
		fail(w, http.StatusBadRequest, err)
		return
	}
	expand, err := decodeID(in.Expand)
	if err != nil {
		fail(w, http.StatusBadRequest, err)
		return
	}
	snap, err := s.db.Subgraph(r.Context(), ids, expand, 200)
	reply(w, snap, err)
}

func (s *server) search(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Text string `json:"text"`
	}
	if !body(w, r, &in) {
		return
	}
	if in.Text = strings.TrimSpace(in.Text); in.Text == "" {
		fail(w, http.StatusBadRequest, errors.New("nothing to search for"))
		return
	}
	found, err := s.db.Search(r.Context(), in.Text, searchRows)
	reply(w, map[string]any{"vertices": found}, err)
}

func (s *server) schema(w http.ResponseWriter, r *http.Request) {
	out, err := s.db.Schema(r.Context(), s.Limit)
	reply(w, out, err)
}

type elementInput struct {
	ID    json.RawMessage `json:"id"`
	Label string          `json:"label"`
	Out   json.RawMessage `json:"out"`
	In    json.RawMessage `json:"in"`
	Props []graph.Prop    `json:"props"`
}

func (s *server) createVertex(w http.ResponseWriter, r *http.Request) {
	var in elementInput
	if !body(w, r, &in) {
		return
	}
	id, err := decodeID(in.ID)
	if in.Label = strings.TrimSpace(in.Label); err == nil && in.Label == "" {
		err = errors.New("a vertex needs a label")
	}
	if err != nil {
		fail(w, http.StatusBadRequest, err)
		return
	}
	v, err := s.db.CreateVertex(r.Context(), &graph.Vertex{ID: id, Label: in.Label, Props: in.Props})
	reply(w, v, err)
}

func (s *server) createEdge(w http.ResponseWriter, r *http.Request) {
	var in elementInput
	if !body(w, r, &in) {
		return
	}
	id, err := decodeID(in.ID)
	if in.Label = strings.TrimSpace(in.Label); err == nil && in.Label == "" {
		err = errors.New("an edge needs a label")
	}
	if err != nil {
		fail(w, http.StatusBadRequest, err)
		return
	}
	ends, err := decodeIDs([]json.RawMessage{in.Out, in.In})
	if err != nil {
		fail(w, http.StatusBadRequest, err)
		return
	}
	e, err := s.db.CreateEdge(r.Context(), &graph.Edge{ID: id, Label: in.Label, Out: ends[0], In: ends[1], Props: in.Props})
	reply(w, e, err)
}

func (s *server) update(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Kind  string          `json:"kind"`
		ID    json.RawMessage `json:"id"`
		Base  []graph.Prop    `json:"base"`
		Want  []graph.Prop    `json:"want"`
		Force bool            `json:"force"`
	}
	if !body(w, r, &in) {
		return
	}
	ids, err := decodeIDs([]json.RawMessage{in.ID})
	if err != nil {
		fail(w, http.StatusBadRequest, err)
		return
	}
	change := &graph.Change{ID: ids[0], Base: in.Base, Want: in.Want, Force: in.Force}
	switch in.Kind {
	case "vertex":
		v, err := s.db.UpdateVertex(r.Context(), change)
		reply(w, v, err)
	case "edge":
		e, err := s.db.UpdateEdge(r.Context(), change)
		reply(w, e, err)
	default:
		fail(w, http.StatusBadRequest, errors.New("kind must be vertex or edge"))
	}
}

type deletion struct {
	Vertices []json.RawMessage `json:"vertices"`
	Edges    []json.RawMessage `json:"edges"`
}

func (s *server) previewDelete(w http.ResponseWriter, r *http.Request) {
	var in deletion
	if !body(w, r, &in) {
		return
	}
	vertices, err := decodeIDs(in.Vertices)
	if err != nil {
		fail(w, http.StatusBadRequest, err)
		return
	}
	n, err := s.db.CountEdges(r.Context(), vertices)
	reply(w, map[string]any{"edges": n}, err)
}

func (s *server) delete(w http.ResponseWriter, r *http.Request) {
	var in deletion
	if !body(w, r, &in) {
		return
	}
	vertices, err := decodeIDs(in.Vertices)
	if err != nil {
		fail(w, http.StatusBadRequest, err)
		return
	}
	edges, err := decodeIDs(in.Edges)
	if err != nil {
		fail(w, http.StatusBadRequest, err)
		return
	}
	reply(w, map[string]any{}, s.db.Delete(r.Context(), vertices, edges))
}

func (s *server) console(w http.ResponseWriter, r *http.Request) {
	var in struct {
		Query string `json:"query"`
	}
	if !body(w, r, &in) {
		return
	}
	if strings.TrimSpace(in.Query) == "" {
		fail(w, http.StatusBadRequest, errors.New("the query is empty"))
		return
	}
	out, err := s.db.Script(r.Context(), in.Query, consoleRows)
	reply(w, out, err)
}

func (s *server) export(w http.ResponseWriter, r *http.Request) {
	vertices, edges, err := s.db.All(r.Context())
	if err != nil {
		reply(w, nil, err)
		return
	}
	// Build the file first, so that a value that cannot be exported is an error
	// and not a short file.
	var buf bytes.Buffer
	if err := graph.WriteGraphSON(&buf, vertices, edges); err != nil {
		reply(w, nil, err)
		return
	}
	w.Header().Set("Content-Type", "application/x-ndjson")
	w.Header().Set("Content-Disposition", `attachment; filename="graph-`+time.Now().Format("20060102-150405")+`.json"`)
	_, _ = w.Write(buf.Bytes())
}

func (s *server) importFile(w http.ResponseWriter, r *http.Request) {
	vertices, edges, err := graph.ReadGraphSON(http.MaxBytesReader(w, r.Body, maxImport))
	if err != nil {
		fail(w, http.StatusBadRequest, err)
		return
	}
	q := r.URL.Query()
	opt := graph.ImportOptions{Replace: q.Get("replace") == "true", NewIDs: q.Get("ids") == "new"}
	err = s.db.Import(r.Context(), vertices, edges, opt)
	reply(w, map[string]any{"vertices": len(vertices), "edges": len(edges)}, err)
}
