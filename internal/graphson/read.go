package graphson

import (
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"io"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

type jsonEdge struct {
	ID         json.RawMessage            `json:"id"`
	InV        json.RawMessage            `json:"inV"`
	Properties map[string]json.RawMessage `json:"properties"`
}

type jsonVertexProp struct {
	Value      json.RawMessage            `json:"value"`
	Properties map[string]json.RawMessage `json:"properties"`
}

type jsonVertex struct {
	ID         json.RawMessage             `json:"id"`
	Label      string                      `json:"label"`
	OutE       map[string][]jsonEdge       `json:"outE"`
	Properties map[string][]jsonVertexProp `json:"properties"`
}

// Read parses an adjacency list, either one vertex per line or wrapped
// in {"vertices": [...]}. It checks the whole file, so a bad file is refused
// before anything is written.
func Read(r io.Reader) (*graph.Elements, error) {
	lines, err := readLines(r)
	if err != nil {
		return nil, err
	}
	known := map[string]bool{}
	vertices := make([]*graph.Vertex, 0, len(lines))
	var edges []*graph.Edge
	for _, l := range lines {
		v, err := l.vertex()
		if err != nil {
			return nil, fmt.Errorf("vertex %s: %w", l.ID, err)
		}
		key := graph.Key(v.ID)
		if known[key] {
			return nil, fmt.Errorf("vertex id %v appears twice", v.ID)
		}
		known[key] = true
		out, err := l.edges(v.ID)
		if err != nil {
			return nil, fmt.Errorf("an edge of vertex %s: %w", l.ID, err)
		}
		vertices = append(vertices, v)
		edges = append(edges, out...)
	}
	if err := checkEdges(edges, known); err != nil {
		return nil, err
	}
	return &graph.Elements{Vertices: vertices, Edges: edges}, nil
}

// checkEdges refuses ids that repeat, and ends that are not among the known vertices.
func checkEdges(edges []*graph.Edge, known map[string]bool) error {
	seen := map[string]bool{}
	for _, e := range edges {
		if key := graph.Key(e.ID); e.ID != nil {
			if seen[key] {
				return fmt.Errorf("edge id %v appears twice", e.ID)
			}
			seen[key] = true
		}
		if !known[graph.Key(e.In)] {
			return fmt.Errorf("edge %v points to vertex %v, which is not in the file", e.ID, e.In)
		}
	}
	return nil
}

func readLines(r io.Reader) ([]jsonVertex, error) {
	dec := json.NewDecoder(r)
	var lines []jsonVertex
	for n := 1; ; n++ {
		var item struct {
			jsonVertex
			Vertices []jsonVertex `json:"vertices"`
		}
		err := dec.Decode(&item)
		switch {
		case errors.Is(err, io.EOF) && len(lines) == 0:
			return nil, errors.New("the file has no vertices")
		case errors.Is(err, io.EOF):
			return lines, nil
		case err != nil:
			return nil, fmt.Errorf("vertex %d is not valid GraphSON: %w", n, err)
		case item.Vertices != nil:
			lines = append(lines, item.Vertices...)
		case len(item.ID) == 0:
			return nil, fmt.Errorf("vertex %d has no id: is this a GraphSON adjacency list?", n)
		default:
			lines = append(lines, item.jsonVertex)
		}
	}
}

func (l *jsonVertex) vertex() (*graph.Vertex, error) {
	id, err := fromGraphSON(l.ID)
	if err != nil {
		return nil, err
	}
	v := &graph.Vertex{ID: id, Label: cmp.Or(l.Label, "vertex")} // the name TinkerPop gives to no label
	for k, values := range l.Properties {
		for _, item := range values {
			p := graph.Prop{Key: k}
			if p.Value, err = fromGraphSON(item.Value); err != nil {
				return nil, fmt.Errorf("property %s: %w", k, err)
			}
			if p.Meta, err = readProps(item.Properties); err != nil {
				return nil, fmt.Errorf("property %s: %w", k, err)
			}
			v.Props = append(v.Props, p)
		}
	}
	graph.SortProps(v.Props)
	return v, nil
}

func (l *jsonVertex) edges(from any) ([]*graph.Edge, error) {
	var out []*graph.Edge
	for label, list := range l.OutE {
		for _, item := range list {
			e := &graph.Edge{Label: label, Out: from}
			var err error
			if e.ID, err = fromGraphSON(item.ID); err != nil {
				return nil, err
			}
			if e.In, err = fromGraphSON(item.InV); err != nil {
				return nil, err
			}
			if e.Props, err = readProps(item.Properties); err != nil {
				return nil, err
			}
			out = append(out, e)
		}
	}
	return out, nil
}

func readProps(in map[string]json.RawMessage) ([]graph.Prop, error) {
	var out []graph.Prop
	for k, raw := range in {
		v, err := fromGraphSON(raw)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", k, err)
		}
		out = append(out, graph.Prop{Key: k, Value: v})
	}
	graph.SortProps(out)
	return out, nil
}
