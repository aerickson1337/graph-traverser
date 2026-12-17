package gremlin

import (
	"context"
	"errors"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// CreateVertex adds a vertex. A nil ID lets the graph choose one.
func (db *DB) CreateVertex(ctx context.Context, v *graph.Vertex) (*graph.Vertex, error) {
	return write(ctx, db, func(s *session) (*graph.Vertex, error) {
		return one(s.vertices(addVertex(s.g.AddV(v.Label), v, true)))
	})
}

func addVertex(t *gremlingo.GraphTraversal, v *graph.Vertex, withID bool) *gremlingo.GraphTraversal {
	if withID && v.ID != nil {
		t = t.Property(gremlingo.T.Id, v.ID)
	}
	count := map[string]int{}
	for _, p := range v.Props {
		count[p.Key]++
	}
	for _, p := range v.Props {
		t = setVertexProp(t, p, count[p.Key] > 1)
	}
	return t
}

func setVertexProp(t *gremlingo.GraphTraversal, p graph.Prop, multi bool) *gremlingo.GraphTraversal {
	args := []any{gremlingo.Cardinality.Single, p.Key, p.Value}
	if multi {
		args[0] = gremlingo.Cardinality.List
	}
	for _, m := range p.Meta {
		args = append(args, m.Key, m.Value)
	}
	return t.Property(args...)
}

// CreateEdge adds an edge between two existing vertices.
func (db *DB) CreateEdge(ctx context.Context, e *graph.Edge) (*graph.Edge, error) {
	return write(ctx, db, func(s *session) (*graph.Edge, error) {
		t := s.g.V(e.Out).AddE(e.Label).To(anon.V(e.In))
		return one(s.edges(setEdgeProps(t, e, true)))
	})
}

func setEdgeProps(t *gremlingo.GraphTraversal, e *graph.Edge, withID bool) *gremlingo.GraphTraversal {
	if withID && e.ID != nil {
		t = t.Property(gremlingo.T.Id, e.ID)
	}
	for _, p := range e.Props {
		t = t.Property(p.Key, p.Value)
	}
	return t
}

func one[T any](list []*T, err error) (*T, error) {
	if err != nil {
		return nil, err
	}
	if len(list) == 0 {
		return nil, ErrNotFound
	}
	return list[0], nil
}

// UpdateVertex applies an edit in a single traversal, which graphs with
// transactions commit or reject as a whole.
func (db *DB) UpdateVertex(ctx context.Context, c *graph.Change) (*graph.Vertex, error) {
	get := func(s *session) (*graph.Vertex, error) { return one(s.vertices(s.g.V(c.ID))) }
	current, err := read(ctx, db, get)
	if err != nil {
		return nil, err
	}
	keys, err := c.Check(current.Props, current)
	if err != nil || len(keys) == 0 {
		return current, err
	}
	err = run(ctx, db, func(s *session) error {
		t := s.g.V(c.ID)
		now, want := graph.ByKey(current.Props), graph.ByKey(c.Want)
		var adds []graph.Prop
		for _, k := range keys {
			drop, add := graph.Plan(now[k], want[k])
			for _, p := range drop {
				t = t.SideEffect(anon.Properties(k).HasId(p.ID).Drop())
			}
			adds = append(adds, add...)
		}
		for _, p := range adds {
			t = setVertexProp(t, p, len(now[p.Key]) > 1 || len(want[p.Key]) > 1)
		}
		return <-t.Iterate()
	})
	if err != nil {
		return nil, err
	}
	return read(ctx, db, get)
}

// UpdateEdge is UpdateVertex for edges, whose properties hold one value each.
func (db *DB) UpdateEdge(ctx context.Context, c *graph.Change) (*graph.Edge, error) {
	want := graph.ByKey(c.Want)
	if len(want) < len(c.Want) {
		return nil, errors.New("an edge can hold only one value per property name")
	}
	get := func(s *session) (*graph.Edge, error) { return one(s.edges(s.g.E(c.ID))) }
	current, err := read(ctx, db, get)
	if err != nil {
		return nil, err
	}
	keys, err := c.Check(current.Props, current)
	if err != nil || len(keys) == 0 {
		return current, err
	}
	err = run(ctx, db, func(s *session) error {
		t := s.g.E(c.ID)
		for _, k := range keys {
			if list := want[k]; len(list) == 0 {
				t = t.SideEffect(anon.Properties(k).Drop())
			} else {
				t = t.Property(k, list[0].Value)
			}
		}
		return <-t.Iterate()
	})
	if err != nil {
		return nil, err
	}
	return read(ctx, db, get)
}

// CountEdges returns how many edges would go with these vertices.
func (db *DB) CountEdges(ctx context.Context, vertices []any) (int64, error) {
	if len(vertices) == 0 {
		return 0, nil
	}
	return read(ctx, db, func(s *session) (int64, error) {
		return count(s.g.V(vertices...).BothE().Dedup().Count())
	})
}

func count(t *gremlingo.GraphTraversal) (int64, error) {
	r, err := t.Next()
	if err != nil {
		return 0, err
	}
	return r.GetInt64()
}

// Delete removes edges and vertices. Deleting a vertex also deletes its edges.
func (db *DB) Delete(ctx context.Context, vertices, edges []any) error {
	return run(ctx, db, func(s *session) error {
		// Never pass an empty list on: g.V().drop() would empty the graph.
		if len(edges) > 0 {
			if err := <-s.g.E(edges...).Drop().Iterate(); err != nil {
				return err
			}
		}
		if len(vertices) > 0 {
			return <-s.g.V(vertices...).Drop().Iterate()
		}
		return nil
	})
}
