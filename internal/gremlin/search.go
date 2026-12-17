package gremlin

import (
	"context"
	"strings"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// Search finds elements whose label, id, or any property's name or value
// contains text, up to limit vertices and as many edges.
func (db *DB) Search(ctx context.Context, text string, limit int) (*graph.Found, error) {
	return read(ctx, db, func(s *session) (*graph.Found, error) {
		has := gremlingo.TextP.Containing(strings.ToLower(text))
		matching := func(t *gremlingo.GraphTraversal) *gremlingo.GraphTraversal {
			return t.Or(
				anon.Label().ToLower().Is(has),
				anon.Id().AsString().ToLower().Is(has),
				anon.Properties().Value().AsString().ToLower().Is(has),
				anon.Properties().Key().ToLower().Is(has),
			).Limit(limit)
		}
		out := &graph.Found{Ends: []*graph.Vertex{}}
		var err error
		if out.Vertices, err = s.vertices(matching(s.g.V())); err != nil {
			return nil, err
		}
		if out.Edges, err = s.edges(matching(s.g.E())); err != nil || len(out.Edges) == 0 {
			return out, err
		}
		ends := make([]any, 0, 2*len(out.Edges))
		for _, e := range out.Edges {
			ends = append(ends, e.Out, e.In)
		}
		out.Ends, err = s.vertices(s.g.V(ends...).Dedup())
		return out, err
	})
}
