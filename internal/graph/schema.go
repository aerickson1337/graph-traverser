package graph

import (
	"cmp"
	"context"
	"fmt"
	"slices"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"
)

// Schema describes what is in the graph. Counts are exact. Property details come
// from the elements looked at, which is all of them unless Sampled is set.
type Schema struct {
	Vertices    []*LabelInfo `json:"vertices"`
	Edges       []*LabelInfo `json:"edges"`
	Connections []Connection `json:"connections"`
	Sampled     bool         `json:"sampled"`
}

// LabelInfo is one vertex or edge label.
type LabelInfo struct {
	Label string      `json:"label"`
	Count int64       `json:"count"`
	Seen  int         `json:"seen"`
	Props []*PropInfo `json:"props"`
}

// PropInfo is one property key on a label. Types maps a type to the number of
// elements that use it: more than one type is often a bug in the writer.
type PropInfo struct {
	Key   string         `json:"key"`
	On    int            `json:"on"`
	Multi bool           `json:"multi"`
	Types map[string]int `json:"types"`
}

// Connection counts the edges of one label between two vertex labels.
type Connection struct {
	From  string `json:"from"`
	Edge  string `json:"edge"`
	To    string `json:"to"`
	Count int64  `json:"count"`
}

// Schema works the schema out from the data.
func (db *DB) Schema(ctx context.Context, limit int) (*Schema, error) {
	return read(ctx, db, func(g *gremlingo.GraphTraversalSource) (*Schema, error) {
		vertices, err := describe(g.V().GroupCount().By(gremlingo.T.Label), func(label any) ([][]Prop, error) {
			found, fetchErr := fetchVertices(g.V().HasLabel(label).Limit(limit))
			props := make([][]Prop, len(found))
			for i, v := range found {
				props[i] = v.Props
			}
			return props, fetchErr
		})
		if err != nil {
			return nil, err
		}
		edges, err := describe(g.E().GroupCount().By(gremlingo.T.Label), func(label any) ([][]Prop, error) {
			found, fetchErr := fetchEdges(g.E().HasLabel(label).Limit(limit))
			props := make([][]Prop, len(found))
			for i, e := range found {
				props[i] = e.Props
			}
			return props, fetchErr
		})
		if err != nil {
			return nil, err
		}
		links, err := connections(g)
		if err != nil {
			return nil, err
		}
		out := &Schema{Vertices: vertices, Edges: edges, Connections: links}
		for _, l := range slices.Concat(vertices, edges) {
			out.Sampled = out.Sampled || l.Count > int64(l.Seen)
		}
		return out, nil
	})
}

// describe turns a count by label into one LabelInfo each, most common first.
// sample returns the properties of some elements with a label.
func describe(byLabel *gremlingo.GraphTraversal, sample func(label any) ([][]Prop, error)) ([]*LabelInfo, error) {
	counts, err := groupCount(byLabel)
	if err != nil {
		return nil, err
	}
	out := make([]*LabelInfo, 0, len(counts))
	for label, n := range counts {
		seen, err := sample(label)
		if err != nil {
			return nil, err
		}
		info := &LabelInfo{Label: fmt.Sprint(label), Count: n, Seen: len(seen), Props: []*PropInfo{}}
		for _, props := range seen {
			info.add(props)
		}
		slices.SortFunc(info.Props, func(a, b *PropInfo) int { return cmp.Compare(a.Key, b.Key) })
		out = append(out, info)
	}
	slices.SortFunc(out, func(a, b *LabelInfo) int {
		return cmp.Or(cmp.Compare(b.Count, a.Count), cmp.Compare(a.Label, b.Label))
	})
	return out, nil
}

func connections(g *gremlingo.GraphTraversalSource) ([]Connection, error) {
	rows, err := g.E().Project("from", "edge", "to").By(anon.OutV().Label()).By(gremlingo.T.Label).By(anon.InV().Label()).
		GroupCount().Unfold().Project("k", "n").By(gremlingo.Column.Keys).By(gremlingo.Column.Values).ToList()
	if err != nil {
		return nil, err
	}
	out := make([]Connection, 0, len(rows))
	for _, r := range rows {
		m, _ := r.Data.(map[any]any)
		k, _ := m["k"].(map[any]any)
		n, _ := m["n"].(int64)
		out = append(out, Connection{fmt.Sprint(k["from"]), fmt.Sprint(k["edge"]), fmt.Sprint(k["to"]), n})
	}
	slices.SortFunc(out, func(a, b Connection) int {
		return cmp.Or(cmp.Compare(b.Count, a.Count), cmp.Compare(a.From, b.From), cmp.Compare(a.Edge, b.Edge), cmp.Compare(a.To, b.To))
	})
	return out, nil
}

func groupCount(t *gremlingo.GraphTraversal) (map[any]int64, error) {
	r, err := t.Next()
	if err != nil {
		return nil, err
	}
	m, _ := r.Data.(map[any]any)
	out := make(map[any]int64, len(m))
	for k, v := range m {
		out[k], _ = v.(int64)
	}
	return out, nil
}

func (l *LabelInfo) add(props []Prop) {
	for key, list := range byKey(props) {
		var info *PropInfo
		for _, p := range l.Props {
			if p.Key == key {
				info = p
			}
		}
		if info == nil {
			info = &PropInfo{Key: key, Types: map[string]int{}}
			l.Props = append(l.Props, info)
		}
		info.On++
		info.Multi = info.Multi || len(list) > 1
		seen := map[string]bool{}
		for _, p := range list {
			if t := Encode(p.Value).T; !seen[t] {
				seen[t] = true
				info.Types[t]++
			}
		}
	}
}
