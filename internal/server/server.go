// Package server exposes the graph to the browser as a small JSON API.
package server

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"log/slog"
	"net/http"
	"strings"

	"github.com/aerickson1337/graph-traverser/internal/graph"
	"github.com/aerickson1337/graph-traverser/internal/gremlin"
)

// Config holds what the server needs besides the graph.
type Config struct {
	Assets       fs.FS
	GremlinURL   string
	Source       string // the traversal source, to show
	ReadOnly     bool
	Console      string       // one of the Console constants
	Limit        int          // most vertices to load at once
	Views        []graph.View // all there is to open, the first of it with the page; the whole graph if empty
	AllowedHosts []string     // "*" for any: when something in front checks the host
	Version      string
	// Caption says what to write under vertices; see ParseCaption. Each user can
	// still choose their own per label in the UI.
	Caption Caption
	// Allow, if set, decides per request whether an action is allowed, on top of
	// ReadOnly and Console: it can take away, never give.
	Allow func(r *http.Request, action string) bool
	// Logger gets what goes wrong; slog.Default() if nil.
	Logger *slog.Logger
	// FrameAncestors are the pages that may show the viewer in a frame, as CSP
	// sources such as 'self' or https://admin.example.com; see
	// CheckFrameAncestors. None if empty, against clickjacking.
	FrameAncestors []string
	// Show and Hide name parts of the viewer, for who wants others than the usual ones; see CheckParts.
	Show, Hide []string
	// Embedded is for a viewer inside another program, whose users are not the ones who run the database.
	Embedded bool
	// Theme has the colors of the viewer, for who wants others than its own.
	Theme Theme
	// Brand has the name and the logo of the site that the viewer is part of.
	Brand Brand
}

// The actions that Config.Allow is asked about. Reading is not one: whoever
// can reach the viewer can read.
const (
	ActionEdit     = "edit"     // create, change and delete vertices, edges and properties
	ActionImport   = "import"   // add a GraphSON file's elements; needs edit as well
	ActionGenerate = "generate" // add made-up test data; needs edit as well
	ActionConsole  = "console"  // run the console's scripts or traversals; needs edit as well
)

// What the console runs.
const (
	ConsoleGroovy     = "groovy"     // any script, so any code on the Gremlin Server
	ConsoleTraversals = "traversals" // traversals and no other code
	ConsoleOff        = "off"
)

const (
	maxBody     = 4 << 20
	maxImport   = 256 << 20
	consoleRows = 1000
	searchRows  = 50
	// How many neighbors come with one vertex at a time.
	neighborRows = 200
)

type server struct {
	Config
	db    *gremlin.DB
	watch *watchers
	csp   string // the Content-Security-Policy of every answer
}

// Viewer is the viewer's HTTP handler.
type Viewer struct {
	http.Handler
	watch *watchers
}

// LetGo answers the requests that wait for a change in the graph at once, and
// holds no more: for http.Server.RegisterOnShutdown, which does not end requests.
func (v *Viewer) LetGo() { v.watch.letGo() }

// Wait waits for the read of the graph under way, if there is one, to end:
// after LetGo it ends at once, and no other starts. Then the database can close.
func (v *Viewer) Wait() { v.watch.wait() }

// New returns the viewer's HTTP handler.
func New(db *gremlin.DB, cfg Config) (*Viewer, error) {
	assets, err := newStatic(cfg.Assets, &cfg.Theme, &cfg.Brand)
	if err != nil {
		return nil, err
	}
	if cfg.Logger == nil {
		cfg.Logger = slog.Default()
	}
	if err := CheckFrameAncestors(cfg.FrameAncestors); err != nil {
		return nil, err
	}
	if err := CheckParts(cfg.Show, cfg.Hide); err != nil {
		return nil, err
	}
	s := &server{Config: cfg, db: db, csp: policy(cfg.FrameAncestors)}
	if len(s.Views) == 0 {
		s.Views = graph.WholeGraph()
	}
	s.watch = newWatchers(s.Views, func(ctx context.Context) (any, error) { return db.Load(ctx, cfg.Limit) }, func(view *graph.View, own bool) readView {
		return (&gremlin.ViewReader{DB: db, View: view, Limit: cfg.Limit, NoGroovy: own && cfg.Console != ConsoleGroovy}).Read
	})
	mux := http.NewServeMux()
	mux.Handle("GET /", assets)
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("ok\n")) })
	mux.HandleFunc("GET /api/info", s.info)
	mux.HandleFunc("GET /api/graph", s.load)
	mux.HandleFunc("GET /api/schema", s.schema)
	mux.HandleFunc("GET /api/export", s.shown(PartExport, s.export))
	mux.HandleFunc("GET /api/export/schema", s.exportSchema)
	mux.HandleFunc("POST /api/subgraph", s.subgraph)
	mux.HandleFunc("POST /api/search", answer(s, s.search))
	mux.HandleFunc("POST /api/delete/preview", answer(s, s.previewDelete))
	mux.HandleFunc("POST /api/schema/read", s.readSchema)
	mux.HandleFunc("POST /api/vertex", s.writes(ActionEdit, answer(s, s.createVertex)))
	mux.HandleFunc("POST /api/edge", s.writes(ActionEdit, answer(s, s.createEdge)))
	mux.HandleFunc("POST /api/update", s.writes(ActionEdit, answer(s, s.update)))
	mux.HandleFunc("POST /api/delete", s.writes(ActionEdit, answer(s, s.delete)))
	mux.HandleFunc("POST /api/import", s.writes(ActionImport, s.importFile))
	mux.HandleFunc("POST /api/generate", s.writes(ActionGenerate, answer(s, s.generate)))
	// The console counts as a write: there is no telling what a script will do.
	mux.HandleFunc("POST /api/console", s.writes(ActionConsole, answer(s, s.console)))
	// A view runs what the browser sends, as the console does. So it takes the same
	// right, and a POST: another site can have a browser send any GET.
	mux.HandleFunc("POST /api/view", s.allowed(ActionConsole, answer(s, s.ownView)))
	sites := http.NewCrossOriginProtection()
	sites.SetDenyHandler(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		s.fail(w, http.StatusForbidden, errors.New("a page of another site may not change anything here"))
	}))
	return &Viewer{s.guard(sites.Handler(s.unserved(mux))), s.watch}, nil
}

// unserved answers requests for an endpoint that is not there, or not with this
// method, in JSON as every other failure. The mux would say it in plain text.
func (s *server) unserved(mux *http.ServeMux) http.Handler {
	const ui = "GET /" // takes every path that has no endpoint
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if _, pattern := mux.Handler(r); !strings.HasPrefix(r.URL.Path, "/api/") || pattern != "" && pattern != ui {
			mux.ServeHTTP(w, r)
			return
		}
		for _, method := range []string{http.MethodGet, http.MethodPost} {
			other := r.Clone(r.Context())
			other.Method = method
			if _, pattern := mux.Handler(other); pattern != "" && pattern != ui {
				w.Header().Set("Allow", method)
				s.fail(w, http.StatusMethodNotAllowed, fmt.Errorf("%s takes %s, not %s", r.URL.Path, method, r.Method))
				return
			}
		}
		s.fail(w, http.StatusNotFound, fmt.Errorf("there is no %s", r.URL.Path))
	})
}
