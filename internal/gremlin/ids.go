package gremlin

import (
	"context"
	"math/rand/v2"

	"github.com/google/uuid"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// Some graphs cannot give a new vertex an id. A TinkerTransactionGraph with
// edgeIdManager=UUID and another vertexIdManager is one (TinkerPop 3.7.4): it tries a
// number, looks whether an edge has it, and refuses the number as the id of an edge.
// Every addV() without an id fails there, so the ids have to come from here.

func newUUID() any { return uuid.New() }

func newText() any { return uuid.NewString() }

// numbers counts up from anywhere, within what an int holds: a graph with
// vertexIdManager=INTEGER cuts off the rest of a larger number, and two may become one.
func numbers() func() any {
	n := rand.Int64N(1 << 30) //nolint:gosec // an id, not a secret
	return func() any {
		n++
		return n
	}
}

// withIDs calls try with ways to make up vertex ids until one works, after a try
// without them failed with err. If none does, the error stays err.
func (db *DB) withIDs(ctx context.Context, err error, try func(newID func() any) error) error {
	if !WrongID(err) {
		return err
	}
	ways := []func() any{newUUID, numbers()}
	if db.hasTextIDs(ctx) {
		ways = append([]func() any{newText}, ways...)
	}
	for _, newID := range ways {
		again := try(newID)
		if again == nil {
			return nil
		}
		if !WrongID(again) {
			return again
		}
	}
	return err
}

// hasTextIDs reports whether the vertices there have text for an id.
func (db *DB) hasTextIDs(ctx context.Context) bool {
	found, err := read(ctx, db, func(s *session) (bool, error) {
		ids, err := s.g.V().Limit(1).Id().ToList()
		if err != nil || len(ids) == 0 {
			return false, err
		}
		_, text := ids[0].Data.(string)
		return text, nil
	})
	return err == nil && found
}

// renumbered is a copy of in with new ids for the vertices, and none for the edges.
func renumbered(in *graph.Elements, newID func() any) *graph.Elements {
	out := &graph.Elements{Vertices: make([]*graph.Vertex, len(in.Vertices)), Edges: make([]*graph.Edge, len(in.Edges))}
	ids := make(map[string]any, len(in.Vertices))
	for i, v := range in.Vertices {
		c := *v
		c.ID = newID()
		ids[graph.Key(v.ID)], out.Vertices[i] = c.ID, &c
	}
	end := func(id any) any {
		if now, ok := ids[graph.Key(id)]; ok {
			return now
		}
		return id
	}
	for i, e := range in.Edges {
		c := *e
		c.ID, c.Out, c.In = nil, end(e.Out), end(e.In)
		out.Edges[i] = &c
	}
	return out
}
