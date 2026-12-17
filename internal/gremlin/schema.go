package gremlin

import (
	"context"
	"fmt"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// Schema works the schema out from the data. It looks at the properties of up to
// limit elements of each label, and counts all of them.
func (db *DB) Schema(ctx context.Context, limit int) (*graph.Schema, error) {
	return read(ctx, db, func(s *session) (*graph.Schema, error) {
		vertices, err := s.describe(s.g.V(), func(label any) (out [][]graph.Prop, err error) {
			found, err := s.vertices(s.g.V().HasLabel(label).Limit(limit))
			for _, v := range found {
				out = append(out, v.Props)
			}
			return out, err
		})
		if err != nil {
			return nil, err
		}
		edges, err := s.describe(s.g.E(), func(label any) (out [][]graph.Prop, err error) {
			found, err := s.edges(s.g.E().HasLabel(label).Limit(limit))
			for _, e := range found {
				out = append(out, e.Props)
			}
			return out, err
		})
		if err != nil {
			return nil, err
		}
		links, err := s.connections()
		if err != nil {
			return nil, err
		}
		return graph.NewSchema(vertices, edges, links), nil
	})
}

func (s *session) describe(all *gremlingo.GraphTraversal, sample func(label any) ([][]graph.Prop, error)) ([]*graph.LabelInfo, error) {
	counts, err := groupCount(all.GroupCount().By(gremlingo.T.Label))
	if err != nil {
		return nil, err
	}
	out := make([]*graph.LabelInfo, 0, len(counts))
	for label, n := range counts {
		seen, err := sample(label)
		if err != nil {
			return nil, err
		}
		if err := s.step(); err != nil {
			return nil, err
		}
		out = append(out, graph.Describe(fmt.Sprint(label), n, seen))
	}
	return out, nil
}

func (s *session) connections() ([]graph.Connection, error) {
	rows, err := s.g.E().Project("from", "edge", "to").By(anon.OutV().Label()).By(gremlingo.T.Label).By(anon.InV().Label()).
		GroupCount().Unfold().Project("k", "n").By(gremlingo.Column.Keys).By(gremlingo.Column.Values).ToList()
	if err != nil {
		return nil, err
	}
	out := make([]graph.Connection, 0, len(rows))
	for _, r := range rows {
		m, _ := r.Data.(map[any]any)
		k, _ := m["k"].(map[any]any)
		n, _ := m["n"].(int64)
		out = append(out, graph.Connection{From: fmt.Sprint(k["from"]), Edge: fmt.Sprint(k["edge"]), To: fmt.Sprint(k["to"]), Count: n})
	}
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
