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
		matching := func(t *gremlingo.GraphTraversal) *gremlingo.GraphTraversal { return matches(t, q).Limit(limit) }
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

// matches keeps the elements that fit all of a valid query.
func matches(t *gremlingo.GraphTraversal, q graph.Query) *gremlingo.GraphTraversal {
	if q.Text != "" {
		t = anywhere(t, q.Text)
	}
	for _, word := range q.Words {
		t = anywhere(t, word)
	}
	for _, term := range q.Terms {
		t = t.Filter(fits(term))
	}
	return t
}

func anywhere(t *gremlingo.GraphTraversal, text string) *gremlingo.GraphTraversal {
	has := gremlingo.TextP.Containing(strings.ToLower(text))
	tests := []any{
		anon.Label().ToLower().Is(has),
		anon.Id().AsString().ToLower().Is(has),
		anon.Properties().Value().AsString().ToLower().Is(has),
		anon.Properties().Key().ToLower().Is(has),
	}
	if from, to, ok := graph.DateSpan(text); ok {
		tests = append(tests, anon.Properties().Value().Is(gremlingo.P.Between(from, to)))
	}
	return t.Or(tests...)
}

// fits is true for elements that a valid term is true for. It has to agree with
// web/src/model/query.ts, which searches what is loaded.
func fits(t graph.Term) *gremlingo.GraphTraversal {
	switch t.Key {
	case "label":
		return named(anon.Label(), t)
	case "id":
		return named(anon.Id().AsString(), t)
	}
	value := func() *gremlingo.GraphTraversal {
		if t.AnyCase {
			return anon.Properties().Where(anon.Key().ToLower().Is(strings.ToLower(t.Key))).Value()
		}
		return anon.Properties(t.Key).Value()
	}
	bound, _ := t.Bound()
	switch t.Op {
	case graph.OpMore:
		return value().Is(gremlingo.P.Gt(bound))
	case graph.OpLess:
		return value().Is(gremlingo.P.Lt(bound))
	}
	// Gremlin writes numbers and dates as Java does, 12.0 and Thu Jul 04, and the viewer
	// as 12 and 1996-07-04. So these are compared as what they are, too.
	like := text(value().AsString(), t)
	if same := asItself(t); same != nil {
		return anon.Or(like, value().Is(same))
	}
	return like
}

// named compares a label or an id. They are text, which has no order.
func named(name *gremlingo.GraphTraversal, t graph.Term) *gremlingo.GraphTraversal {
	if t.Op == graph.OpMore || t.Op == graph.OpLess {
		return anon.Not(anon.Identity())
	}
	return text(name, t)
}

func text(have *gremlingo.GraphTraversal, t graph.Term) *gremlingo.GraphTraversal {
	want := strings.ToLower(t.Value)
	if t.Op == graph.OpIs {
		return have.ToLower().Is(want)
	}
	return have.ToLower().Is(gremlingo.TextP.Containing(want))
}

// asItself is what a number or a date has to be to fit, or nil if the term names none.
func asItself(t graph.Term) gremlingo.Predicate {
	if t.Op == graph.OpIs {
		if exact, ok := t.Exact(); ok {
			return gremlingo.P.Eq(exact)
		}
		return nil
	}
	if from, to, ok := graph.DateSpan(t.Value); ok {
		return gremlingo.P.Between(from, to)
	}
	return nil
}
