package gremlin

import (
	"context"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// maxEdges is the same for every way of loading, or refreshing would seem to add
// and remove edges that were there all along.
const maxEdges = 20000

// Load reads the graph, up to limit vertices.
func (db *DB) Load(ctx context.Context, limit int) (*graph.Snapshot, error) {
	return read(ctx, db, func(s *session) (*graph.Snapshot, error) {
		vertices, err := s.vertices(s.g.V().Limit(limit + 1))
		if err != nil {
			return nil, err
		}
		if len(vertices) > limit {
			return edgesAmong(s, vertices[:limit], true)
		}
		edges, err := s.edges(s.g.E().Limit(maxEdges + 1))
		if err != nil {
			return nil, err
		}
		return snapshot(vertices, edges, false), nil
	})
}

func snapshot(vertices []*graph.Vertex, edges []*graph.Edge, truncated bool) *graph.Snapshot {
	cut := len(edges) > maxEdges
	if cut {
		edges = edges[:maxEdges]
	}
	return &graph.Snapshot{Elements: graph.Elements{Vertices: notNil(vertices), Edges: graph.Between(vertices, edges)}, Truncated: truncated, EdgesCut: cut}
}

func notNil(v []*graph.Vertex) []*graph.Vertex {
	if v == nil {
		return []*graph.Vertex{}
	}
	return v
}

func edgesAmong(s *session, vertices []*graph.Vertex, truncated bool) (*graph.Snapshot, error) {
	if len(vertices) == 0 {
		return snapshot(nil, nil, truncated), nil
	}
	all := graph.IDs(vertices)
	// The server looks an end up in the set it made of these vertices. Given the ids
	// instead, it goes through the whole list for each edge: 0.8 s where this takes 0.03.
	// UNTESTED ON NEPTUNE: measured and tested on TinkerGraph (Gremlin Server 3.7.4) only.
	// If this is slow or fails there, the form before it was
	// OutE().Where(anon.InV().HasId(gremlingo.P.Within(all...))).
	edges, err := s.edges(s.g.V(all...).Aggregate("these").OutE().Where(anon.InV().Where(gremlingo.P.Within("these"))).Limit(maxEdges + 1))
	if err != nil {
		return nil, err
	}
	return snapshot(vertices, edges, truncated), nil
}

// Subgraph reads the given vertices and the edges among them. With expand set it
// also adds that vertex's neighbors, up to limit of them. They go first, so that
// if there are too many edges for all, the ones just asked for are there.
func (db *DB) Subgraph(ctx context.Context, want []any, expand any, limit int) (*graph.Snapshot, error) {
	return read(ctx, db, func(s *session) (*graph.Snapshot, error) {
		var all []any
		truncated := false
		if expand != nil {
			rows, err := s.g.V(expand).Both().Dedup().Limit(limit + 1).Id().ToList()
			if err != nil {
				return nil, err
			}
			if truncated = len(rows) > limit; truncated {
				rows = rows[:limit]
			}
			all = append(all, expand)
			for _, r := range rows {
				all = append(all, r.Data)
			}
		}
		all = append(all, want...)
		if len(all) == 0 { // g.V() without ids would mean every vertex
			return snapshot(nil, nil, false), nil
		}
		vertices, err := s.vertices(s.g.V(all...).Dedup())
		if err != nil {
			return nil, err
		}
		return edgesAmong(s, vertices, truncated)
	})
}

// All reads the whole graph.
func (db *DB) All(ctx context.Context) (*graph.Elements, error) {
	return read(ctx, db, func(s *session) (*graph.Elements, error) {
		vertices, err := s.vertices(s.g.V())
		if err != nil {
			return nil, err
		}
		if stepErr := s.step(); stepErr != nil {
			return nil, stepErr
		}
		edges, err := s.edges(s.g.E())
		return &graph.Elements{Vertices: vertices, Edges: graph.Between(vertices, edges)}, err
	})
}
