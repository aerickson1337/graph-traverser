package server

import (
	"context"
	"errors"
	"strings"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

var errConsoleOff = errors.New("the console of this viewer is off")

func (s *server) createVertex(ctx context.Context, in *NewElement) (any, error) {
	if in.Label = strings.TrimSpace(in.Label); in.Label == "" {
		return nil, bad("a vertex needs a label")
	}
	return s.db.CreateVertex(ctx, &graph.Vertex{ID: in.ID.value, Label: in.Label, Props: in.Props})
}

func (s *server) createEdge(ctx context.Context, in *NewElement) (any, error) {
	if in.Label = strings.TrimSpace(in.Label); in.Label == "" {
		return nil, bad("an edge needs a label")
	}
	ends, err := given(in.Out, in.In)
	if err != nil {
		return nil, err
	}
	return s.db.CreateEdge(ctx, &graph.Edge{ID: in.ID.value, Label: in.Label, Out: ends[0], In: ends[1], Props: in.Props})
}

func (s *server) update(ctx context.Context, in *UpdateRequest) (any, error) {
	ids, err := given(in.ID)
	if err != nil {
		return nil, err
	}
	change := &graph.Change{ID: ids[0], Base: in.Base, Want: in.Want, Force: in.Force}
	switch in.Kind {
	case "vertex":
		return s.db.UpdateVertex(ctx, change)
	case "edge":
		return s.db.UpdateEdge(ctx, change)
	}
	return nil, bad("kind must be vertex or edge")
}

func (s *server) previewDelete(ctx context.Context, in *Deletion) (any, error) {
	vertices, err := given(in.Vertices...)
	if err != nil {
		return nil, err
	}
	n, err := s.db.CountEdges(ctx, vertices)
	return DeletePreview{n}, err
}

func (s *server) delete(ctx context.Context, in *Deletion) (any, error) {
	vertices, err := given(in.Vertices...)
	if err != nil {
		return nil, err
	}
	edges, err := given(in.Edges...)
	if err != nil {
		return nil, err
	}
	return struct{}{}, s.db.Delete(ctx, vertices, edges)
}

func (s *server) console(ctx context.Context, in *ConsoleRequest) (any, error) {
	if s.Console == ConsoleOff {
		return nil, errConsoleOff
	}
	if strings.TrimSpace(in.Query) == "" {
		return nil, bad("the query is empty")
	}
	return s.db.Script(ctx, in.Query, s.Console == ConsoleGroovy, consoleRows)
}
