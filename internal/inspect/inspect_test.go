package inspect

import (
	"bytes"
	"encoding/json"
	"reflect"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/graph"
	"github.com/aerickson1337/graph-traverser/internal/graphtest"
)

func shop() *graph.Elements {
	return &graph.Elements{
		Vertices: []*graph.Vertex{
			{ID: int64(1), Label: "order", Props: []graph.Prop{{Key: "total", Value: int32(5)}}},
			{ID: int64(2), Label: "customer", Props: []graph.Prop{{Key: "name", Value: "Ada"}}},
		},
		Edges: []*graph.Edge{{ID: int64(3), Label: "placed", Out: int64(2), In: int64(1)}},
	}
}

func TestCompare(t *testing.T) {
	now := shop()
	now.Vertices = append(now.Vertices[:1], &graph.Vertex{ID: int64(4), Label: "Order", Props: []graph.Prop{{Key: "total", Value: int32(1)}}},
		&graph.Vertex{ID: int64(5), Label: "order", Props: []graph.Prop{{Key: "totl", Value: int32(1)}}})
	now.Vertices[0].Props[0].Value, now.Edges = "5", nil
	var b strings.Builder
	Compare(shop(), now).Text(&b, 10)
	want := `2 added (1 Order, 1 order), 1 changed (1 order), 1 removed (1 customer) with 1 of the edges
~ order 1  total: 5 → "5" (int → string)
+ Order 4  total: 1
+ order 5  totl: 1
- customer 2 with 1 of its edges  name: "Ada"
! order.total is written as string, but it was int on 1 before
! vertex label "Order" was not in the graph before
! order.totl is a property that no order had before
`
	if b.String() != want {
		t.Errorf("got\n%s", b.String())
	}
}

func TestCompareEdges(t *testing.T) {
	now := shop()
	now.Edges = append(now.Edges, &graph.Edge{ID: int64(6), Label: "placed", Out: int64(1), In: int64(2)}, &graph.Edge{ID: int64(7), Label: "placed", Out: int64(2), In: int64(2)})
	var b strings.Builder
	Compare(shop(), now).Text(&b, 10)
	want := `2 added (2 placed)
+ placed 6  order 1 → customer 2
+ placed 7  customer 2 → customer 2
! placed goes from order to customer, the wrong way round? 1 went from customer to order before
! placed goes from customer to customer, which none did before
`
	if b.String() != want {
		t.Errorf("got\n%s", b.String())
	}
}

// A mistake that is in the graph already is still one.
func TestCompareWithTheMajority(t *testing.T) {
	at := func(id int64, label string, props ...graph.Prop) *graph.Vertex {
		return &graph.Vertex{ID: id, Label: label, Props: props}
	}
	flight := func(id int64, key string, seats any) *graph.Vertex {
		return at(id, "flight", graph.Prop{Key: key, Value: "LHR"}, graph.Prop{Key: "seats", Value: seats})
	}
	link := func(id, out, in int64) *graph.Edge { return &graph.Edge{ID: id, Label: "serves", Out: out, In: in} }
	old := &graph.Elements{Vertices: []*graph.Vertex{at(1, "airport")}}
	for i := range int64(20) {
		old.Vertices = append(old.Vertices, flight(10+i, "gateCode", int32(100)))
		old.Edges = append(old.Edges, link(100+i, 10+i, 1))
	}
	old.Vertices = append(old.Vertices, flight(40, "gatecode", int64(100)))
	old.Edges = append(old.Edges, link(140, 1, 40))
	now := &graph.Elements{Vertices: append(slices.Clone(old.Vertices), flight(41, "gatecode", int64(100)), at(42, "flight")), Edges: append(slices.Clone(old.Edges), link(141, 1, 41))}
	want := []string{
		"flight.gatecode is called gateCode on 20 others",
		"flight.seats is written as long, but it was int on 20, long on 1 before",
		"flight is added without seats, which all 21 had before",
		"serves goes from airport to flight, the wrong way round? 20 went from flight to airport before",
	}
	if got := Compare(old, now).Notes; !reflect.DeepEqual(got, want) {
		t.Errorf("got %q", got)
	}
}

func TestHintsForASearch(t *testing.T) {
	s := &graph.Schema{Vertices: []*graph.LabelInfo{graph.Describe("flight", 1, [][]graph.Prop{{{Key: "at", Value: time.Unix(0, 0)}}})}}
	got := HintsFor(Terms([]string{"label:flihgt", "at:>2020", "seats:3", "id:7"}), s)
	want := []string{`the graph has no label "flihgt". Did you mean "flight"?`, "at is a date. Compare it with a whole one, as in at:>2026-01-31", `the graph has no property "seats"`}
	if !reflect.DeepEqual(got, want) {
		t.Errorf("got %q", got)
	}
}

func TestCheck(t *testing.T) {
	if found := Check(shop()); len(found) != 0 {
		t.Errorf("a sound graph: %+v", found)
	}
	g := shop()
	for id, v := range map[int64]any{10: "5", 11: int32(6), 12: int32(7)} {
		g.Vertices = append(g.Vertices, &graph.Vertex{ID: id, Label: "order", Props: []graph.Prop{{Key: "total", Value: v}}})
	}
	g.Vertices = append(g.Vertices, &graph.Vertex{ID: int64(13), Label: "Customer", Props: []graph.Prop{{Key: "name", Value: "Ben "}}},
		&graph.Vertex{ID: int64(14), Label: "customer", Props: []graph.Prop{{Key: "Name", Value: "Cy"}}}, &graph.Vertex{ID: int64(15), Label: "customer", Props: []graph.Prop{{Key: "name", Value: "Di"}}})
	g.Edges = append(g.Edges, &graph.Edge{ID: int64(20), Label: "placed", Out: int64(15), In: int64(11)}, &graph.Edge{ID: int64(21), Label: "placed", Out: int64(12), In: int64(15)})
	var b strings.Builder
	Findings(&b, Check(g), 10)
	want := `! order.total has more than one type (int on 3, string on 1). It is string on 10
! Customer.name starts or ends with a space on 13
! 2 placed go from customer to order, but the other way on 21
! property of customer "name" (2 times) is written "Name" on 14
! vertex label "customer" (3 times) is written "Customer" on 13
`
	if b.String() != want {
		t.Errorf("got\n%s", b.String())
	}
}

func TestNear(t *testing.T) {
	asked := Asked(`g.V().has("customer","name","Ada Fox").out("placed").has('total', gt(5)).has("city","Oslo")`)
	if want := []graph.Term{{Key: "name", Op: ":", Value: "Ada Fox"}, {Key: "city", Op: ":", Value: "Oslo"}}; !reflect.DeepEqual(asked, want) {
		t.Fatalf("got %+v", asked)
	}
	found := func(name string) *graph.Found {
		return &graph.Found{Elements: graph.Elements{Vertices: []*graph.Vertex{{ID: int64(2), Label: "customer", Props: []graph.Prop{{Key: "name", Value: name}}}}}}
	}
	for name, want := range map[string]string{"Ada Fox": "", "Ada Foxglove": "", "ada fox ": `no name is exactly "Ada Fox", but customer 2 has "ada fox "`} {
		if got := Near(asked[0], found(name)); got != want {
			t.Errorf("%q: got %q", name, got)
		}
	}
}

func TestMapsKeepKeysThatReadTheSame(t *testing.T) {
	if got := string(Plain(graph.Encode(map[any]any{int32(1): "a", "1": "b"}))); !strings.HasPrefix(got, "[[") || !json.Valid([]byte(got)) {
		t.Errorf("got %s", got)
	}
	if got := string(Plain(graph.Encode(map[any]any{"k": int32(1)}))); got != `{"k":1}` {
		t.Errorf("got %s", got)
	}
}

func TestSavedGraphIsTheSame(t *testing.T) {
	in := shop()
	in.Vertices[0].Props = graphtest.Props()
	var b bytes.Buffer
	if err := Save(&b, in); err != nil {
		t.Fatal(err)
	}
	out, err := Read(&b)
	if err != nil {
		t.Fatal(err)
	}
	if d := Compare(in, out); len(d.Changes) != 0 {
		t.Errorf("got %+v", d.Changes)
	}
}

func TestPlainIsJSON(t *testing.T) {
	for k, v := range graphtest.Values() {
		if raw := Plain(graph.Encode(v)); !json.Valid(raw) {
			t.Errorf("%s: %s", k, raw)
		}
	}
}

func TestHints(t *testing.T) {
	info := func(label string, key string, v any) *graph.LabelInfo {
		return graph.Describe(label, 1, [][]graph.Prop{{{Key: key, Value: v}}})
	}
	s := &graph.Schema{Vertices: []*graph.LabelInfo{info("order", "total", int32(1)), info("employee", "title", "x")}, Edges: []*graph.LabelInfo{info("placed", "at", "x")}}
	for query, want := range map[string][]string{
		`g.V().hasLabel("order").values("total")`:           nil,
		`g.V().hasLabel("orders")`:                          {`the graph has no label "orders". Did you mean "order"?`},
		`g.V().hasLabel('order').values('totl')`:            {`order has no property "totl". Did you mean "total"?`},
		`g.V().hasLabel('employee').values('totl')`:         {`employee has no property "totl". Did you mean "title"?`},
		`g.V().out('plcaed')`:                               {`the graph has no edge label "plcaed". Did you mean "placed"?`},
		`g.V().has("order","total",gt("5"))`:                {`total is a number (int on 1), and "5" is text, which never equals or compares with one`},
		`g.V().has("total",gt(5)).has("title",within("a"))`: nil,
		`g.V().has(T.id, "zzz")`:                            nil,
	} {
		if got := Hints(query, s); !reflect.DeepEqual(got, want) {
			t.Errorf("%s: got %q", query, got)
		}
	}
}
