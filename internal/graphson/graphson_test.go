package graphson

import (
	"bytes"
	"io"
	"reflect"
	"slices"
	"strings"
	"testing"

	"github.com/aerickson1337/graph-traverser/internal/graph"
	"github.com/aerickson1337/graph-traverser/internal/graphtest"
)

func TestRoundTrip(t *testing.T) {
	v := &graph.Vertex{ID: int64(1), Label: "person"}
	for i, p := range graphtest.Props() {
		p.ID = int64(i)
		v.Props = append(v.Props, p)
	}
	v.Props = append(v.Props, graph.Prop{ID: "m", Key: "withMeta", Value: "x", Meta: []graph.Prop{{Key: "since", Value: int32(3)}}})
	graph.SortProps(v.Props)
	w := &graph.Vertex{ID: "two", Label: "person"}
	e := &graph.Edge{ID: int32(9), Label: "knows", Out: int64(1), In: "two", Props: []graph.Prop{{Key: "weight", Value: 0.5}}}
	in := &graph.Elements{Vertices: []*graph.Vertex{v, w}, Edges: []*graph.Edge{e}}
	var buf bytes.Buffer
	if err := Write(&buf, in); err != nil {
		t.Fatal(err)
	}
	first := buf.String()
	out, err := Read(&buf)
	if err != nil {
		t.Fatal(err)
	}
	vs, es := out.Vertices, out.Edges
	if len(vs) != 2 || len(es) != 1 || !sameValues(vs[0].Props, v.Props) || !reflect.DeepEqual(es[0], e) {
		t.Fatalf("got %+v %+v", vs, es)
	}
	for _, p := range vs[0].Props {
		if p.Key == "withMeta" && (len(p.Meta) != 1 || p.Meta[0].Value != int32(3)) {
			t.Errorf("meta-properties were lost: %+v", p)
		}
	}
	// Maps and sets come in any order, but two exports of one graph should not differ.
	for range 20 {
		buf.Reset()
		if err := Write(&buf, in); err != nil || buf.String() != first {
			t.Fatalf("a second export differs: %v", err)
		}
	}
}

func sameValues(a, b []graph.Prop) bool {
	return slices.EqualFunc(a, b, func(x, y graph.Prop) bool { return x.Key == y.Key && graph.Same(x.Value, y.Value) })
}

func TestStrip(t *testing.T) {
	in := &graph.Elements{Vertices: []*graph.Vertex{{ID: int64(1), Label: "job", Props: []graph.Prop{
		{Key: "ok", Value: "x"}, {Key: "unit", Value: graph.Opaque{Text: "DAYS"}}, {Key: "nested", Value: []any{graph.Opaque{Text: "DAYS"}}},
	}}}}
	if err := Write(io.Discard, in); err == nil {
		t.Error("an opaque value was written")
	}
	if left := Strip(in); !reflect.DeepEqual(left, map[string]int{"job.unit": 1, "job.nested": 1}) {
		t.Errorf("left out %v", left)
	}
	if err := Write(io.Discard, in); err != nil || len(in.Vertices[0].Props) != 1 {
		t.Errorf("got %+v, %v", in.Vertices[0].Props, err)
	}
}

func TestReadRejects(t *testing.T) {
	for name, in := range map[string]string{
		"empty": "", "not json": "hello", "no id": `{"label":"x"}`,
		"duplicate":             `{"id":1,"label":"a"}{"id":1,"label":"a"}`,
		"two edges with one id": `{"id":1,"label":"a","outE":{"e":[{"id":2,"inV":1},{"id":2,"inV":1}]}}`,
		"dangling":              `{"id":1,"label":"a","outE":{"e":[{"id":2,"inV":7}]}}`,
	} {
		if _, err := Read(strings.NewReader(in)); err == nil {
			t.Errorf("%s was accepted", name)
		}
	}
}
