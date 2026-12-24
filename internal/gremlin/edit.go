package gremlin

import (
	"context"
	"errors"
	"math"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// CreateVertex adds a vertex. A nil ID lets the graph choose one.
func (db *DB) CreateVertex(ctx context.Context, v *graph.Vertex) (*graph.Vertex, error) {
	var made *graph.Vertex
	create := func(v *graph.Vertex) (err error) {
		made, err = write(ctx, db, func(s *session) (*graph.Vertex, error) {
			return one(s.vertices(addVertex(s.g.AddV(v.Label), v, true)))
		})
		return err
	}
	err := create(v)
	if v.ID == nil {
		err = db.withIDs(ctx, err, func(newID func() any) error {
			c := *v
			c.ID = newID()
			return create(&c)
		})
	}
	return made, err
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
// transactions commit or reject as a whole. The traversal writes only if the
// properties it changes still hold what was read. On a graph without
// transactions, such as a plain TinkerGraph, another write can still slip in
// between that test and the write, but no longer between two requests.
func (db *DB) UpdateVertex(ctx context.Context, c *graph.Change) (*graph.Vertex, error) {
	return edit(ctx, db, c, editing[graph.Vertex]{
		get:   func(s *session) (*graph.Vertex, error) { return one(s.vertices(s.g.V(c.ID))) },
		props: func(v *graph.Vertex) []graph.Prop { return v.Props },
		save: func(s *session, current *graph.Vertex, keys []string) (bool, error) {
			t := s.g.V(c.ID)
			now, want := graph.ByKey(current.Props), graph.ByKey(c.Want)
			for _, k := range keys {
				// A value that is written again gets a new id, so the ids say whether
				// the values are still the ones that were read.
				t = t.Where(anon.Properties(k).Count().Is(int64(len(now[k]))))
				for _, p := range now[k] {
					t = t.Where(anon.Properties(k).HasId(p.ID))
				}
			}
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
			return saved(t)
		}})
}

// UpdateEdge is UpdateVertex for edges, whose properties hold one value each.
func (db *DB) UpdateEdge(ctx context.Context, c *graph.Change) (*graph.Edge, error) {
	want := graph.ByKey(c.Want)
	if len(want) < len(c.Want) {
		return nil, errors.New("an edge can hold only one value per property name")
	}
	return edit(ctx, db, c, editing[graph.Edge]{
		get:   func(s *session) (*graph.Edge, error) { return one(s.edges(s.g.E(c.ID))) },
		props: func(e *graph.Edge) []graph.Prop { return e.Props },
		save: func(s *session, current *graph.Edge, keys []string) (bool, error) {
			t := s.g.E(c.ID)
			now := graph.ByKey(current.Props)
			for _, k := range keys {
				switch list := now[k]; {
				case len(list) == 0:
					t = t.HasNot(k)
				case !checkable(list[0].Value):
					t = t.Has(k) // so only that it is still there
				default:
					t = t.Has(k, list[0].Value)
				}
			}
			for _, k := range keys {
				if list := want[k]; len(list) == 0 {
					t = t.SideEffect(anon.Properties(k).Drop())
				} else {
					t = t.Property(k, list[0].Value)
				}
			}
			return saved(t)
		}})
}

// editTries bounds how often an edit is tried again when the element changes
// between reading it and writing to it.
const editTries = 3

// editing says how to read an element of type T and save an edit of it.
type editing[T any] struct {
	get   func(*session) (*T, error)
	props func(*T) []graph.Prop
	save  func(s *session, current *T, keys []string) (bool, error) // false: what was read has changed
}

// edit reads an element, checks the change against it and saves it. The save
// writes only if the keys it changes still hold what was read; otherwise
// somebody saved in between, and the change is checked again against what they
// wrote, which usually ends in a conflict.
func edit[T any](ctx context.Context, db *DB, c *graph.Change, e editing[T]) (*T, error) {
	for range editTries {
		current, err := read(ctx, db, e.get)
		if err != nil {
			return nil, err
		}
		keys, err := c.Check(e.props(current), current)
		if err != nil || len(keys) == 0 {
			return current, err
		}
		if db.beforeSave != nil {
			db.beforeSave()
		}
		ok, err := write(ctx, db, func(s *session) (bool, error) { return e.save(s, current, keys) })
		if err != nil {
			return nil, err
		}
		if ok {
			return read(ctx, db, e.get)
		}
	}
	return nil, ErrBusy
}

// saved runs a guarded write and reports whether its guards let it through.
func saved(t *gremlingo.GraphTraversal) (bool, error) {
	ids, err := t.Id().ToList()
	return len(ids) > 0, err
}

// checkable reports whether Gremlin can tell that a property still holds v. A
// value we could not read cannot be sent back to compare, and NaN equals nothing.
func checkable(v any) bool {
	switch v := v.(type) {
	case graph.Opaque:
		return false
	case float64:
		return !math.IsNaN(v)
	case float32:
		return !math.IsNaN(float64(v))
	}
	return true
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
