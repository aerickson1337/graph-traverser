package graph

import (
	"bytes"
	"context"
	"errors"
	"os"
	"slices"
	"strings"
	"testing"
	"time"
)

// These tests need a Gremlin Server whose graph they may EMPTY. They only run
// when GRAPH_TRAVERSER_TEST_URL names one.
func testDB(t *testing.T) (*DB, context.Context) {
	t.Helper()
	url := os.Getenv("GRAPH_TRAVERSER_TEST_URL")
	if url == "" {
		t.Skip("GRAPH_TRAVERSER_TEST_URL is not set")
	}
	db := New(Config{URL: url, TraversalSource: "g", Timeout: 10 * time.Second})
	t.Cleanup(db.Close)
	ctx := t.Context()
	script(t, db, "g.V().drop()")
	return db, ctx
}

func script(t *testing.T, db *DB, q string) *ScriptResult {
	t.Helper()
	r, err := db.Script(context.Background(), q, 100)
	if err != nil {
		t.Fatalf("%s: %v", q, err)
	}
	return r
}

func must[T any](v T, err error) func(*testing.T) T {
	return func(t *testing.T) T {
		t.Helper()
		if err != nil {
			t.Fatal(err)
		}
		return v
	}
}

func TestServerKeepsTypes(t *testing.T) {
	db, ctx := testDB(t)
	in := &Vertex{Label: "sample"}
	for k, v := range samples() {
		in.Props = append(in.Props, Prop{Key: k, Value: v})
	}
	sortProps(in.Props)
	out := must(db.CreateVertex(ctx, in))(t)
	for i, p := range out.Props {
		if !sameValue(p.Value, in.Props[i].Value) {
			t.Errorf("%s: sent %+v, got %+v", p.Key, Encode(in.Props[i].Value), Encode(p.Value))
		}
	}
	r := script(t, db, "g.V().values('long').next().getClass().getSimpleName()")
	if r.Items[0].V != "Long" {
		t.Errorf("a small Long is stored as %v", r.Items[0].V)
	}
}

func find(props []Prop, key string) (out []any) {
	for _, p := range props {
		if p.Key == key {
			out = append(out, p.Value)
		}
	}
	return out
}

func TestUpdateVertex(t *testing.T) {
	db, ctx := testDB(t)
	v := must(db.CreateVertex(ctx, &Vertex{Label: "p", Props: []Prop{
		{Key: "name", Value: "ann", Meta: []Prop{{Key: "by", Value: "app"}}},
		{Key: "age", Value: int64(5)}, {Key: "gone", Value: "x"},
		{Key: "tag", Value: "a"}, {Key: "tag", Value: "b"}, {Key: "tag", Value: "c"},
	}}))(t)
	if got := find(v.Props, "tag"); len(got) != 3 {
		t.Fatalf("tags %v", got)
	}
	// The app writes to a property the editor does not touch.
	script(t, db, "g.V().property(single,'age',6L)")
	want := []Prop{{Key: "new", Value: true}}
	for _, p := range v.Props {
		switch {
		case p.Key == "gone" || p.Value == "a":
			continue
		case p.Key == "name":
			p.Value = "bea"
		case p.Value == "b":
			p.Value = "B"
		}
		want = append(want, p)
	}
	got := must(db.UpdateVertex(ctx, &Change{ID: v.ID, Base: v.Props, Want: want}))(t)
	if find(got.Props, "age")[0] != int64(6) {
		t.Error("the save undid the app's write")
	}
	if find(got.Props, "name")[0] != "bea" || find(got.Props, "gone") != nil || find(got.Props, "new")[0] != true {
		t.Errorf("got %+v", got.Props)
	}
	tags := find(got.Props, "tag")
	if len(tags) != 2 || !slices.Contains(tags, "B") || !slices.Contains(tags, "c") {
		t.Errorf("tags %v", tags)
	}
	for _, p := range got.Props {
		if p.Key == "name" && (len(p.Meta) != 1 || p.Meta[0].Value != "app") {
			t.Errorf("the edit dropped meta-properties: %+v", p)
		}
	}

	// Saving over a property that moved is refused, then allowed with Force.
	stale := &Change{ID: v.ID, Base: []Prop{{Key: "age", Value: int64(5)}}, Want: []Prop{{Key: "age", Value: int64(7)}}}
	var c *Conflict
	if _, err := db.UpdateVertex(ctx, stale); !errors.As(err, &c) || c.Keys[0] != "age" {
		t.Fatalf("wanted a conflict on age, got %v", err)
	}
	stale.Force = true
	if got = must(db.UpdateVertex(ctx, stale))(t); find(got.Props, "age")[0] != int64(7) {
		t.Error("force did not save")
	}
	script(t, db, "g.V().drop()")
	if _, err := db.UpdateVertex(ctx, stale); !errors.Is(err, ErrNotFound) {
		t.Errorf("wanted ErrNotFound, got %v", err)
	}
}

func TestEdgesAndDelete(t *testing.T) {
	db, ctx := testDB(t)
	a := must(db.CreateVertex(ctx, &Vertex{Label: "p"}))(t)
	b := must(db.CreateVertex(ctx, &Vertex{Label: "p"}))(t)
	e := must(db.CreateEdge(ctx, &Edge{Label: "knows", Out: a.ID, In: b.ID, Props: []Prop{{Key: "w", Value: 1.5}, {Key: "x", Value: "y"}}}))(t)
	if !sameValue(e.Out, a.ID) || !sameValue(e.In, b.ID) {
		t.Fatal("the edge points the wrong way")
	}
	e = must(db.UpdateEdge(ctx, &Change{ID: e.ID, Base: e.Props, Want: []Prop{{Key: "w", Value: int32(2)}}}))(t)
	if len(e.Props) != 1 || e.Props[0].Value != int32(2) {
		t.Errorf("got %+v", e.Props)
	}
	if _, err := db.CreateEdge(ctx, &Edge{Label: "knows", Out: a.ID, In: "nope"}); err == nil {
		t.Error("an edge to a missing vertex was created")
	}
	if n := must(db.CountEdges(ctx, []any{a.ID, b.ID}))(t); n != 1 {
		t.Errorf("counted %d edges", n)
	}
	if err := db.Delete(ctx, nil, nil); err != nil {
		t.Fatal(err)
	}
	if s := must(db.Load(ctx, 10))(t); len(s.Vertices) != 2 || len(s.Edges) != 1 {
		t.Fatal("deleting nothing deleted something")
	}
	if err := db.Delete(ctx, []any{a.ID}, nil); err != nil {
		t.Fatal(err)
	}
	if s := must(db.Load(ctx, 10))(t); len(s.Vertices) != 1 || len(s.Edges) != 0 {
		t.Errorf("got %d vertices and %d edges", len(s.Vertices), len(s.Edges))
	}
}

func TestReading(t *testing.T) {
	db, ctx := testDB(t)
	script(t, db, "h = g.addV('hub').property('name','Hub One').next(); (1..6).each { g.addV('leaf').property('n', it).addE('to').from(__.V(h.id())).property('via', 'road ' + it).iterate() }")
	s := must(db.Load(ctx, 100))(t)
	if s.Truncated || len(s.Vertices) != 7 || len(s.Edges) != 6 {
		t.Fatalf("got %d, %d, %v", len(s.Vertices), len(s.Edges), s.Truncated)
	}
	if s = must(db.Load(ctx, 3))(t); !s.Truncated || len(s.Vertices) != 3 {
		t.Errorf("limit ignored: %d", len(s.Vertices))
	}
	hits := must(db.Search(ctx, "hub o", 10))(t)
	if len(hits.Vertices) != 1 || len(hits.Edges) != 0 {
		t.Fatalf("search found %+v", hits)
	}
	if n := len(must(db.Search(ctx, "4", 10))(t).Vertices); n < 1 {
		t.Error("search does not look at numbers")
	}
	if n := len(must(db.Search(ctx, "NAM", 10))(t).Vertices); n != 1 {
		t.Errorf("searching for a property name found %d", n)
	}
	if f := must(db.Search(ctx, "Road 3", 10))(t); len(f.Edges) != 1 || len(f.Ends) != 2 || len(f.Vertices) != 0 {
		t.Errorf("searching for an edge property found %+v", f)
	}
	if f := must(db.Search(ctx, "via", 4))(t); len(f.Edges) != 4 || len(f.Ends) != 5 {
		t.Errorf("searching for the name of an edge property found %+v", f)
	}
	s = must(db.Subgraph(ctx, nil, hits.Vertices[0].ID, 4))(t)
	if !s.Truncated || len(s.Vertices) != 5 || len(s.Edges) != 4 {
		t.Errorf("expand gave %d, %d, %v", len(s.Vertices), len(s.Edges), s.Truncated)
	}
	if s = must(db.Subgraph(ctx, nil, nil, 4))(t); len(s.Vertices) != 0 {
		t.Error("an empty subgraph returned the whole graph")
	}
	sc := must(db.Schema(ctx, 100))(t)
	if len(sc.Vertices) != 2 || sc.Vertices[0].Label != "leaf" || sc.Vertices[0].Count != 6 || sc.Vertices[0].Props[0].Types["int"] != 6 {
		t.Errorf("schema %+v", sc.Vertices[0])
	}
	if len(sc.Connections) != 1 || sc.Connections[0] != (Connection{"hub", "to", "leaf", 6}) {
		t.Errorf("connections %+v", sc.Connections)
	}
}

func TestScript(t *testing.T) {
	db, ctx := testDB(t)
	r := must(db.Script(ctx, "(1..5000)", 10))(t)
	if len(r.Items) != 10 || r.Total != 5000 || !r.Truncated {
		t.Errorf("got %d of %d", len(r.Items), r.Total)
	}
	_, err := db.Script(ctx, "g.V().nope()", 10)
	if err == nil || !strings.Contains(err.Error(), "nope") || strings.Contains(err.Error(), "stackTrace") {
		t.Errorf("unhelpful error: %v", err)
	}
}

func TestExportImport(t *testing.T) {
	db, ctx := testDB(t)
	script(t, db, "a = g.addV('p').property('name','ann','since',3).property(list,'tag','x').property(list,'tag','y').property('n',5L).next(); b = g.addV('p').next(); g.V(a.id()).addE('knows').to(__.V(b.id())).property('w',0.5d).iterate()")
	vs, es, err := db.All(ctx)
	if err != nil {
		t.Fatal(err)
	}
	var file bytes.Buffer
	if err := WriteGraphSON(&file, vs, es); err != nil {
		t.Fatal(err)
	}
	text := file.String()
	parse := func() ([]*Vertex, []*Edge) {
		v, e, err := ReadGraphSON(strings.NewReader(text))
		if err != nil {
			t.Fatal(err)
		}
		return v, e
	}
	v, e := parse()
	if err := db.Import(ctx, v, e, ImportOptions{}); err == nil || !strings.Contains(err.Error(), "already in use") {
		t.Errorf("wanted an id clash, got %v", err)
	}
	if err := db.Import(ctx, v, e, ImportOptions{Replace: true}); err != nil {
		t.Fatal(err)
	}
	s := must(db.Load(ctx, 100))(t)
	if len(s.Vertices) != 2 || len(s.Edges) != 1 {
		t.Fatalf("after replace: %d, %d", len(s.Vertices), len(s.Edges))
	}
	r := script(t, db, "g.V().has('name','ann').has('n',5L).where(properties('name').has('since',3)).where(out('knows')).values('tag')")
	if len(r.Items) != 2 {
		t.Errorf("the replaced graph differs: %+v", r.Items)
	}
	if err := db.Import(ctx, v, e, ImportOptions{NewIDs: true}); err != nil {
		t.Fatal(err)
	}
	if s = must(db.Load(ctx, 100))(t); len(s.Vertices) != 4 || len(s.Edges) != 2 {
		t.Errorf("after adding: %d, %d", len(s.Vertices), len(s.Edges))
	}

	// A failed import must leave everything as it was, on any graph.
	bad := append(append([]*Edge{}, e...), &Edge{Label: "broken", Out: v[0].ID, In: "missing"})
	for _, opt := range []ImportOptions{{Replace: true}, {Replace: true, NewIDs: true}} {
		if err := db.Import(ctx, v, bad, opt); err == nil || !strings.Contains(err.Error(), "put back") {
			t.Fatalf("%+v: got %v", opt, err)
		}
		if s = must(db.Load(ctx, 100))(t); len(s.Vertices) != 4 || len(s.Edges) != 2 {
			t.Errorf("a failed import left %d, %d", len(s.Vertices), len(s.Edges))
		}
	}
}
