package server

import (
	"bytes"
	"context"
	"encoding/json"
	"maps"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/graph"
	"github.com/aerickson1337/graph-traverser/internal/graphson"
	"github.com/aerickson1337/graph-traverser/internal/gremlin"
	"github.com/aerickson1337/graph-traverser/internal/sample"
)

func download(w http.ResponseWriter, kind, mime string, content []byte) {
	w.Header().Set("Content-Type", mime)
	w.Header().Set("Content-Disposition", `attachment; filename="`+kind+`-`+time.Now().Format("20060102-150405")+`.json"`)
	_, _ = w.Write(content)
}

// export sends the whole graph. It refuses if a value has no form in the file,
// unless it is told to leave such values out.
func (s *server) export(w http.ResponseWriter, r *http.Request) {
	all, err := s.db.All(r.Context())
	if err != nil {
		reply(w, nil, err)
		return
	}
	if left := graphson.Strip(all); len(left) > 0 && r.URL.Query().Get("partial") != "true" {
		total := 0
		for _, n := range left {
			total += n
		}
		names := slices.Sorted(maps.Keys(left))
		send(w, http.StatusUnprocessableEntity, map[string]any{
			"error": "values of types that the file has no form for, in " + strings.Join(names, ", "), "left": names, "count": total,
		})
		return
	}
	// Build the file first, so that a problem is an error and not a short file.
	var buf bytes.Buffer
	if err := graphson.Write(&buf, all); err != nil {
		reply(w, nil, err)
		return
	}
	download(w, "graph", "application/x-ndjson", buf.Bytes())
}

// added says how much went into the graph.
func added(in *graph.Elements, err error) (any, error) {
	return map[string]int{"vertices": len(in.Vertices), "edges": len(in.Edges)}, err
}

func (s *server) importFile(w http.ResponseWriter, r *http.Request) {
	in, err := graphson.Read(http.MaxBytesReader(w, r.Body, maxImport))
	if err != nil {
		fail(w, http.StatusBadRequest, err)
		return
	}
	q := r.URL.Query()
	opt := gremlin.ImportOptions{Replace: q.Get("replace") == "true", NewIDs: q.Get("ids") == "new"}
	out, err := added(in, s.db.Import(r.Context(), in, opt))
	reply(w, out, err)
}

func (s *server) exportSchema(w http.ResponseWriter, r *http.Request) {
	found, err := s.db.Schema(r.Context(), s.Limit)
	if err != nil {
		reply(w, nil, err)
		return
	}
	var buf bytes.Buffer
	if err := graph.WriteSchema(&buf, found); err != nil {
		reply(w, nil, err)
		return
	}
	download(w, "schema", "application/json", buf.Bytes())
}

// readSchema checks a schema file and sends it back as the browser shows schemas.
func (s *server) readSchema(w http.ResponseWriter, r *http.Request) {
	found, err := graph.ReadSchema(http.MaxBytesReader(w, r.Body, maxBody))
	if err != nil {
		fail(w, http.StatusBadRequest, err)
		return
	}
	reply(w, graph.NewSchema(found.Vertices, found.Edges, found.Connections), nil)
}

// generate fills the graph with test data for a schema file, or for its own schema.
func (s *server) generate(ctx context.Context, in *struct {
	Schema   json.RawMessage `json:"schema"`
	Vertices int             `json:"vertices"`
	Seed     uint64          `json:"seed"`
	Mark     bool            `json:"mark"`
},
) (any, error) {
	var schema *graph.Schema
	var err error
	if len(in.Schema) > 0 {
		if schema, err = graph.ReadSchema(bytes.NewReader(in.Schema)); err != nil {
			return nil, badRequest{err}
		}
	} else if schema, err = s.db.Schema(ctx, s.Limit); err != nil {
		return nil, err
	}
	if len(schema.Vertices) == 0 {
		return nil, bad("the graph is empty, so there is no schema to go by")
	}
	made, err := sample.Generate(schema, sample.Options{Vertices: in.Vertices, Seed: in.Seed, Mark: in.Mark, Now: time.Now()})
	if err != nil {
		return nil, badRequest{err}
	}
	return added(made, s.db.Import(ctx, made, gremlin.ImportOptions{NewIDs: true}))
}
