package graph

import (
	"encoding/json"
	"errors"
	"fmt"
	"sort"
	"strings"
)

// Prop is one property value. ID and Meta are only set on vertex properties.
type Prop struct {
	ID    any
	Key   string
	Value any
	Meta  []Prop
}

// Vertex is a vertex with all its properties.
type Vertex struct {
	ID    any
	Label string
	Props []Prop
}

// Edge is an edge with all its properties.
type Edge struct {
	ID      any
	Label   string
	Out, In any
	Props   []Prop
}

// PropJSON is a property as JSON, sent and read.
type PropJSON struct {
	ID    *Value     `json:"id,omitempty"`
	Key   string     `json:"key"`
	Value Value      `json:"value"`
	Meta  []PropJSON `json:"meta,omitempty"`
}

// VertexJSON is a vertex as JSON.
type VertexJSON struct {
	ID    Value      `json:"id"`
	Label string     `json:"label"`
	Props []PropJSON `json:"props"`
}

// EdgeJSON is an edge as JSON.
type EdgeJSON struct {
	ID    Value      `json:"id"`
	Label string     `json:"label"`
	Out   Value      `json:"out"`
	In    Value      `json:"in"`
	Props []PropJSON `json:"props"`
}

func encodeProps(in []Prop) []PropJSON {
	out := make([]PropJSON, len(in))
	for i, p := range in {
		out[i] = PropJSON{Key: p.Key, Value: Encode(p.Value), Meta: encodeProps(p.Meta)}
		if p.ID != nil {
			id := Encode(p.ID)
			out[i].ID = &id
		}
	}
	return out
}

// UnmarshalJSON reads the same form that elements are sent in.
func (p *Prop) UnmarshalJSON(b []byte) error {
	var in struct {
		ID    json.RawMessage `json:"id"`
		Key   string          `json:"key"`
		Value json.RawMessage `json:"value"`
		Meta  []Prop          `json:"meta"`
	}
	err := json.Unmarshal(b, &in)
	if err != nil {
		return err
	}
	if in.Key = strings.TrimSpace(in.Key); in.Key == "" {
		return errors.New("every property needs a name")
	}
	p.Key, p.Meta = in.Key, in.Meta
	if len(in.ID) > 0 {
		if p.ID, err = Decode(in.ID); err != nil {
			return err
		}
	}
	if p.Value, err = Decode(in.Value); err != nil {
		return fmt.Errorf("%s: %w", in.Key, err)
	}
	return nil
}

// MarshalJSON implements json.Marshaler.
func (v *Vertex) MarshalJSON() ([]byte, error) {
	return json.Marshal(VertexJSON{Encode(v.ID), v.Label, encodeProps(v.Props)})
}

// MarshalJSON implements json.Marshaler.
func (e *Edge) MarshalJSON() ([]byte, error) {
	return json.Marshal(EdgeJSON{Encode(e.ID), e.Label, Encode(e.Out), Encode(e.In), encodeProps(e.Props)})
}

// SortProps puts properties in order of their key. Values of one key stay as they are.
func SortProps(props []Prop) {
	sort.SliceStable(props, func(i, j int) bool { return props[i].Key < props[j].Key })
}

// Elements is a graph, or a part of one.
type Elements struct {
	Vertices []*Vertex `json:"vertices"`
	Edges    []*Edge   `json:"edges"`
}

// Snapshot is a set of vertices and the edges between them.
type Snapshot struct {
	Elements
	Truncated bool `json:"truncated"` // there are more vertices than these
	EdgesCut  bool `json:"edgesCut"`  // there are more edges between them than fit
	// InView is how many of the vertices, the first ones, belong to the view. The others
	// were asked for besides. Left out where there is no such difference.
	InView int `json:"inView,omitempty"`
	// Since is how far back a view with a time could be read before it was full.
	Since string `json:"since,omitempty"`
}

// Found is what a search turned up. Ends holds the vertices that Edges connect.
type Found struct {
	Elements
	Ends []*Vertex `json:"ends"`
}

// Between keeps the edges whose ends are both present. Vertices and edges come
// from two queries, so the graph may change in between.
func Between(vertices []*Vertex, edges []*Edge) []*Edge {
	known := make(map[string]bool, len(vertices))
	for _, v := range vertices {
		known[Key(v.ID)] = true
	}
	out := make([]*Edge, 0, len(edges))
	for _, e := range edges {
		if known[Key(e.Out)] && known[Key(e.In)] {
			out = append(out, e)
		}
	}
	return out
}

// IDs lists the ids of vertices.
func IDs(vertices []*Vertex) []any {
	out := make([]any, len(vertices))
	for i, v := range vertices {
		out[i] = v.ID
	}
	return out
}
