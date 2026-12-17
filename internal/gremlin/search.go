package gremlin

import (
	"context"
	"strings"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// Search finds elements that fit a query, up to limit vertices and as many edges.
func (db *DB) Search(ctx context.Context, q graph.Query, limit int) (*graph.Found, error) {
	if err := q.Validate(); err != nil {
		return nil, err
	}
	return read(ctx, db, func(s *session) (*graph.Found, error) {
		matching := func(t *gremlingo.GraphTraversal) *gremlingo.GraphTraversal {
			if q.Text != "" {
				t = anywhere(t, q.Text)
			}
			for _, term := range q.Terms {
				t = t.Filter(fits(term))
			}
			return t.Limit(limit)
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

func anywhere(t *gremlingo.GraphTraversal, text string) *gremlingo.GraphTraversal {
	has := gremlingo.TextP.Containing(strings.ToLower(text))
	return t.Or(
		anon.Label().ToLower().Is(has),
		anon.Id().AsString().ToLower().Is(has),
		anon.Properties().Value().AsString().ToLower().Is(has),
		anon.Properties().Key().ToLower().Is(has),
	)
}

// fits is true for elements that a valid term is true for.
func fits(t graph.Term) *gremlingo.GraphTraversal {
	value := anon.Properties(t.Key).Value()
	if t.Op == graph.OpMore || t.Op == graph.OpLess {
		bound, _ := t.Bound()
		if t.Op == graph.OpMore {
			return value.Is(gremlingo.P.Gt(bound))
		}
		return value.Is(gremlingo.P.Lt(bound))
	}
	text := value.AsString()
	switch t.Key {
	case "label":
		text = anon.Label()
	case "id":
		text = anon.Id().AsString()
	}
	want := strings.ToLower(t.Value)
	if t.Op == graph.OpIs {
		return text.ToLower().Is(want)
	}
	return text.ToLower().Is(gremlingo.TextP.Containing(want))
}
