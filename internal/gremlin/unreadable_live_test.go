package gremlin

import (
	"strings"
	"testing"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// One Instant, enum or array used to make the whole graph impossible to open.
func TestUnreadableValues(t *testing.T) {
	db, ctx := testDB(t)
	script(t, db, `
		a = g.addV('job').property('name', 'one').property('when', java.time.Instant.ofEpochMilli(5)).property('unit', java.util.concurrent.TimeUnit.DAYS).
			property('raw', [1, 2] as int[]).property('initial', 'c' as char).property('list', [java.time.Instant.ofEpochMilli(5)]).property('n', 7L).next()
		b = g.addV('job').property('name', 'two', 'seen', java.time.Instant.ofEpochMilli(5)).property('when', 'soon').property('n', 8L).property('list', [1, 2]).next()
		g.V(a.id()).addE('next').to(__.V(b.id())).property('day', java.time.LocalDate.of(2026, 1, 2)).property('w', 1.5d).iterate()`)
	want := map[string]any{
		"name": "one", "when": graph.Opaque{Text: "1970-01-01T00:00:00.005Z"}, "unit": graph.Opaque{Text: "DAYS"},
		"initial": graph.Opaque{Text: "c"}, "list": graph.Opaque{Text: "[1970-01-01T00:00:00.005Z]"}, "n": int64(7),
	}
	all := must(db.Load(ctx, 10))(t)
	if len(all.Vertices) != 2 || len(all.Edges) != 1 {
		t.Fatalf("got %d vertices and %d edges", len(all.Vertices), len(all.Edges))
	}
	byName := map[any]*graph.Vertex{}
	for _, v := range all.Vertices {
		byName[find(v.Props, "name")[0]] = v
	}
	for k, v := range want {
		if got := find(byName["one"].Props, k); len(got) != 1 || !graph.Same(got[0], v) {
			t.Errorf("%s: got %#v", k, got)
		}
	}
	// Under the same key, a value that can be read is still the value itself.
	two := byName["two"]
	if got := find(two.Props, "when"); got[0] != "soon" {
		t.Errorf("when: got %#v", got)
	}
	for _, p := range two.Props {
		if p.Key == "name" && (len(p.Meta) != 1 || !graph.Same(p.Meta[0].Value, want["when"])) {
			t.Errorf("meta-properties: %+v", p.Meta)
		}
	}
	e := all.Edges[0]
	if !graph.Same(find(e.Props, "day")[0], graph.Opaque{Text: "2026-01-02"}) || find(e.Props, "w")[0] != 1.5 {
		t.Errorf("edge: %+v", e.Props)
	}

	// The rest of the element can be edited, and the values we cannot read stay.
	one := byName["one"]
	edited := append([]graph.Prop{}, one.Props...)
	for i := range edited {
		if edited[i].Key == "n" {
			edited[i].Value = int64(9)
		}
	}
	got := must(db.UpdateVertex(ctx, &graph.Change{ID: one.ID, Base: one.Props, Want: edited}))(t)
	if find(got.Props, "n")[0] != int64(9) {
		t.Errorf("got %+v", got.Props)
	}
	if r := script(t, db, "g.V().has('name','one').values('when').next().getClass().getSimpleName()"); r.Items[0].V != "Instant" {
		t.Errorf("when became a %v", r.Items[0].V)
	}
	if s := must(db.Search(ctx, graph.Query{Text: "days"}, 10))(t); len(s.Vertices) != 1 {
		t.Errorf("search found %d", len(s.Vertices))
	}
	if s := must(db.Schema(ctx, 10))(t); s.Vertices[0].Count != 2 || s.Edges[0].Count != 1 {
		t.Errorf("schema %+v", s)
	}
	// It could not put this graph back, so it must not delete it.
	if err := db.Import(ctx, &graph.Elements{Vertices: []*graph.Vertex{{Label: "x"}}}, ImportOptions{Replace: true, NewIDs: true}); err == nil || !strings.Contains(err.Error(), "unit") {
		t.Errorf("got %v", err)
	}
	if got := size(t, db); got != [2]int{2, 1} {
		t.Errorf("%v left", got)
	}

	// Once they are gone, and some time has passed, everything is exact again.
	script(t, db, "g.V().drop().iterate(); g.addV('job').property('list', [1, 2]).iterate()")
	db.foundAt = db.foundAt.Add(-2 * lookAgain)
	if got := find(must(db.Load(ctx, 10))(t).Vertices[0].Props, "list"); !graph.Same(got[0], []any{int32(1), int32(2)}) {
		t.Errorf("list: got %#v", got)
	}
}
