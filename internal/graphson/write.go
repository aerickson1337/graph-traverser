// Package graphson reads and writes GraphSON 3.0 adjacency lists, the format that
// TinkerPop's own g.io() uses, so exports also load without this viewer.
package graphson

import (
	"bufio"
	"encoding/json"
	"fmt"
	"io"
	"slices"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// adjacency collects the edges of each vertex by label. Keys are vertex ids.
type adjacency map[string]map[string][]any

func (a adjacency) add(vertex any, label string, edge any) {
	key := graph.Key(vertex)
	if a[key] == nil {
		a[key] = map[string][]any{}
	}
	a[key][label] = append(a[key][label], edge)
}

func (a adjacency) addTo(line map[string]any, name string, vertex any) {
	if edges := a[graph.Key(vertex)]; edges != nil {
		line[name] = edges
	}
}

// Write writes one vertex per line, each with its edges in both directions.
func Write(w io.Writer, g *graph.Elements) error {
	outE, inE := adjacency{}, adjacency{}
	for _, e := range g.Edges {
		if err := writeEdge(e, outE, inE); err != nil {
			return fmt.Errorf("edge %v: %w", e.ID, err)
		}
	}
	buf := bufio.NewWriter(w)
	enc := json.NewEncoder(buf)
	enc.SetEscapeHTML(false)
	for _, v := range g.Vertices {
		line, err := vertexLine(v)
		if err != nil {
			return fmt.Errorf("vertex %v: %w", v.ID, err)
		}
		outE.addTo(line, "outE", v.ID)
		inE.addTo(line, "inE", v.ID)
		if encErr := enc.Encode(line); encErr != nil {
			return encErr
		}
	}
	return buf.Flush()
}

func writeEdge(e *graph.Edge, outE, inE adjacency) error {
	id, err := toGraphSON(e.ID)
	if err != nil {
		return err
	}
	from, err := toGraphSON(e.Out)
	if err != nil {
		return err
	}
	to, err := toGraphSON(e.In)
	if err != nil {
		return err
	}
	props, err := propsToGraphSON(e.Props)
	if err != nil {
		return err
	}
	out, in := map[string]any{"id": id, "inV": to}, map[string]any{"id": id, "outV": from}
	if len(props) > 0 {
		out["properties"], in["properties"] = props, props
	}
	outE.add(e.Out, e.Label, out)
	inE.add(e.In, e.Label, in)
	return nil
}

func propsToGraphSON(in []graph.Prop) (map[string]any, error) {
	out := make(map[string]any, len(in))
	for _, p := range in {
		v, err := toGraphSON(p.Value)
		if err != nil {
			return nil, fmt.Errorf("property %s: %w", p.Key, err)
		}
		out[p.Key] = v
	}
	return out, nil
}

func vertexLine(v *graph.Vertex) (map[string]any, error) {
	id, err := toGraphSON(v.ID)
	if err != nil {
		return nil, err
	}
	line := map[string]any{"id": id, "label": v.Label}
	props := map[string][]any{}
	for _, p := range v.Props {
		item, err := vertexProp(p)
		if err != nil {
			return nil, fmt.Errorf("property %s: %w", p.Key, err)
		}
		props[p.Key] = append(props[p.Key], item)
	}
	if len(props) > 0 {
		line["properties"] = props
	}
	return line, nil
}

func vertexProp(p graph.Prop) (map[string]any, error) {
	id, err := toGraphSON(p.ID)
	if err != nil {
		return nil, err
	}
	value, err := toGraphSON(p.Value)
	if err != nil {
		return nil, err
	}
	item := map[string]any{"id": id, "value": value}
	if len(p.Meta) > 0 {
		if item["properties"], err = propsToGraphSON(p.Meta); err != nil {
			return nil, err
		}
	}
	return item, nil
}

// Strip takes out the properties whose values the format has no form for. It
// returns the names of their labels and keys, with how many there were.
func Strip(g *graph.Elements) map[string]int {
	left := map[string]int{}
	strip := func(label string, props []graph.Prop) []graph.Prop {
		return slices.DeleteFunc(props, func(p graph.Prop) bool {
			_, err := vertexProp(p)
			if err != nil {
				left[label+"."+p.Key]++
			}
			return err != nil
		})
	}
	for _, v := range g.Vertices {
		v.Props = strip(v.Label, v.Props)
	}
	for _, e := range g.Edges {
		e.Props = strip(e.Label, e.Props)
	}
	return left
}
