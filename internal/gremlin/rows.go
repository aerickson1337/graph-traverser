package gremlin

import (
	"fmt"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

var anon = gremlingo.T__

func (s *session) vertices(t *gremlingo.GraphTraversal) ([]*graph.Vertex, error) {
	// Ids of properties are read too: an edit of one value among several needs them.
	props := anon.Properties().Project("id", "key", "value", "meta").By(gremlingo.T.Id).By(gremlingo.T.Key).By(s.value()).By(s.props()).Fold()
	rows, err := t.Project("id", "label", "props").By(gremlingo.T.Id).By(gremlingo.T.Label).By(props).ToList()
	if err != nil {
		return nil, err
	}
	out := make([]*graph.Vertex, 0, len(rows))
	for _, r := range rows {
		m, ok := r.Data.(map[any]any)
		if !ok {
			return nil, fmt.Errorf("unexpected vertex form %T", r.Data)
		}
		out = append(out, &graph.Vertex{ID: m["id"], Label: fmt.Sprint(m["label"]), Props: s.toProps(m["props"])})
	}
	return out, nil
}

func (s *session) edges(t *gremlingo.GraphTraversal) ([]*graph.Edge, error) {
	rows, err := t.Project("id", "label", "out", "in", "props").By(gremlingo.T.Id).By(gremlingo.T.Label).
		By(anon.OutV().Id()).By(anon.InV().Id()).By(s.props()).ToList()
	if err != nil {
		return nil, err
	}
	out := make([]*graph.Edge, 0, len(rows))
	for _, r := range rows {
		m, ok := r.Data.(map[any]any)
		if !ok {
			return nil, fmt.Errorf("unexpected edge form %T", r.Data)
		}
		out = append(out, &graph.Edge{ID: m["id"], Label: fmt.Sprint(m["label"]), Out: m["out"], In: m["in"], Props: s.toProps(m["props"])})
	}
	return out, nil
}

// props reads the properties of an edge or of a vertex property.
func (s *session) props() *gremlingo.GraphTraversal {
	if len(s.text) == 0 {
		return anon.ValueMap() // faster, and the usual case
	}
	return anon.Properties().Project("key", "value").By(gremlingo.T.Key).By(s.value()).Fold()
}

func (s *session) toProps(in any) []graph.Prop {
	var out []graph.Prop
	switch list := in.(type) {
	case map[any]any:
		for k, v := range list {
			out = append(out, graph.Prop{Key: fmt.Sprint(k), Value: v})
		}
	case []any:
		for _, item := range list {
			p, _ := item.(map[any]any)
			prop := graph.Prop{ID: p["id"], Key: fmt.Sprint(p["key"]), Value: s.toValue(p["value"])}
			if p["meta"] != nil {
				prop.Meta = s.toProps(p["meta"])
			}
			out = append(out, prop)
		}
	}
	graph.SortProps(out)
	return out
}
