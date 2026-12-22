package gremlin

import (
	"context"
	"errors"
	"math"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/graph"
	"github.com/aerickson1337/graph-traverser/internal/graphtest"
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
	r, err := db.Script(context.Background(), q, true, 100)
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
	in := &graph.Vertex{Label: "sample", Props: graphtest.Props()}
	out := must(db.CreateVertex(ctx, in))(t)
	for i, p := range out.Props {
		if !graph.Same(p.Value, in.Props[i].Value) {
			t.Errorf("%s: sent %+v, got %+v", p.Key, graph.Encode(in.Props[i].Value), graph.Encode(p.Value))
		}
	}
	r := script(t, db, "g.V().values('long').next().getClass().getSimpleName()")
	if r.Items[0].V != "Long" {
		t.Errorf("a small Long is stored as %v", r.Items[0].V)
	}
}

func find(props []graph.Prop, key string) (out []any) {
	for _, p := range props {
		if p.Key == key {
			out = append(out, p.Value)
		}
	}
	return out
}

func TestUpdateVertex(t *testing.T) {
	db, ctx := testDB(t)
	v := must(db.CreateVertex(ctx, &graph.Vertex{Label: "p", Props: []graph.Prop{
		{Key: "name", Value: "ann", Meta: []graph.Prop{{Key: "by", Value: "app"}}},
		{Key: "age", Value: int64(5)}, {Key: "gone", Value: "x"},
		{Key: "tag", Value: "a"}, {Key: "tag", Value: "b"}, {Key: "tag", Value: "c"},
	}}))(t)
	if got := find(v.Props, "tag"); len(got) != 3 {
		t.Fatalf("tags %v", got)
	}
	// The app writes to a property the editor does not touch.
	script(t, db, "g.V().property(single,'age',6L)")
	want := []graph.Prop{{Key: "new", Value: true}}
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
	got := must(db.UpdateVertex(ctx, &graph.Change{ID: v.ID, Base: v.Props, Want: want}))(t)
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
	stale := &graph.Change{ID: v.ID, Base: []graph.Prop{{Key: "age", Value: int64(5)}}, Want: []graph.Prop{{Key: "age", Value: int64(7)}}}
	var c *graph.Conflict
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
	a := must(db.CreateVertex(ctx, &graph.Vertex{Label: "p"}))(t)
	b := must(db.CreateVertex(ctx, &graph.Vertex{Label: "p"}))(t)
	e := must(db.CreateEdge(ctx, &graph.Edge{Label: "knows", Out: a.ID, In: b.ID, Props: []graph.Prop{{Key: "w", Value: 1.5}, {Key: "x", Value: "y"}}}))(t)
	if !graph.Same(e.Out, a.ID) || !graph.Same(e.In, b.ID) {
		t.Fatal("the edge points the wrong way")
	}
	e = must(db.UpdateEdge(ctx, &graph.Change{ID: e.ID, Base: e.Props, Want: []graph.Prop{{Key: "w", Value: int32(2)}}}))(t)
	if len(e.Props) != 1 || e.Props[0].Value != int32(2) {
		t.Errorf("got %+v", e.Props)
	}
	if _, err := db.CreateEdge(ctx, &graph.Edge{Label: "knows", Out: a.ID, In: "nope"}); err == nil {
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
	hits := must(db.Search(ctx, graph.Query{Text: "hub o"}, 10))(t)
	if len(hits.Vertices) != 1 || len(hits.Edges) != 0 {
		t.Fatalf("search found %+v", hits)
	}
	if n := len(must(db.Search(ctx, graph.Query{Text: "4"}, 10))(t).Vertices); n < 1 {
		t.Error("search does not look at numbers")
	}
	if n := len(must(db.Search(ctx, graph.Query{Text: "NAM"}, 10))(t).Vertices); n != 1 {
		t.Errorf("searching for a property name found %d", n)
	}
	if f := must(db.Search(ctx, graph.Query{Text: "Road 3"}, 10))(t); len(f.Edges) != 1 || len(f.Ends) != 2 || len(f.Vertices) != 0 {
		t.Errorf("searching for an edge property found %+v", f)
	}
	if f := must(db.Search(ctx, graph.Query{Text: "via"}, 4))(t); len(f.Edges) != 4 || len(f.Ends) != 5 {
		t.Errorf("searching for the name of an edge property found %+v", f)
	}
	for want, terms := range map[int][]graph.Term{
		3: {{Key: "n", Op: graph.OpMore, Value: "3"}},
		2: {{Key: "n", Op: graph.OpMore, Value: "3"}, {Key: "n", Op: graph.OpLess, Value: "5.5"}, {Key: "label", Op: graph.OpIs, Value: "LEAF"}},
		1: {{Key: "name", Op: graph.OpContains, Value: "one"}},
		0: {{Key: "name", Op: graph.OpIs, Value: "one"}},
	} {
		if f := must(db.Search(ctx, graph.Query{Terms: terms}, 10))(t); len(f.Vertices) != want || len(f.Edges) != 0 {
			t.Errorf("%v found %d vertices and %d edges, not %d", terms, len(f.Vertices), len(f.Edges), want)
		}
	}
	// A property that is text on one element and a number on another is no reason to fail.
	if f := must(db.Search(ctx, graph.Query{Text: "hub", Terms: []graph.Term{{Key: "name", Op: graph.OpMore, Value: "3"}}}, 10))(t); len(f.Vertices) != 0 {
		t.Errorf("text is more than a number: %+v", f)
	}
	// Dates and numbers are found by what the viewer shows, not by how Java writes them.
	script(t, db, "g.addV('order').property('at', new Date(836438400000L)).property('price', 12.0d).property('label', 5).iterate()") // 1996-07-04
	for _, c := range []struct {
		want int
		q    graph.Query
	}{
		{1, graph.Query{Text: "1996-07"}},
		{1, graph.Query{Terms: []graph.Term{{Key: "at", Op: graph.OpContains, Value: "1996-07-04"}}}},
		{1, graph.Query{Terms: []graph.Term{{Key: "at", Op: graph.OpIs, Value: "1996-07-04t00:00:00.000z"}}}},
		{1, graph.Query{Terms: []graph.Term{{Key: "at", Op: graph.OpIs, Value: "1996-07-04T00:00:00.000Z"}}}},
		{0, graph.Query{Terms: []graph.Term{{Key: "at", Op: graph.OpIs, Value: "1996-07-04"}}}},
		{0, graph.Query{Terms: []graph.Term{{Key: "at", Op: graph.OpContains, Value: "1996-08"}}}},
		{1, graph.Query{Terms: []graph.Term{{Key: "price", Op: graph.OpIs, Value: "12"}}}},
		{0, graph.Query{Terms: []graph.Term{{Key: "label", Op: graph.OpMore, Value: "3"}}}}, // not the property of that name
	} {
		if f := must(db.Search(ctx, c.q, 10))(t); len(f.Vertices) != c.want {
			t.Errorf("%+v found %d vertices, not %d", c.q, len(f.Vertices), c.want)
		}
	}
	script(t, db, "g.V().hasLabel('order').drop().iterate()")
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
	if len(sc.Connections) != 1 || sc.Connections[0] != (graph.Connection{From: "hub", Edge: "to", To: "leaf", Count: 6}) {
		t.Errorf("connections %+v", sc.Connections)
	}
}

func TestSearchForAKeyInAnyCase(t *testing.T) {
	db, ctx := testDB(t)
	script(t, db, "g.addV('hub').property('name','Hub One').iterate(); (1..6).each { g.addV('leaf').property('n', it).iterate() }")
	// Terms for a name that the browser does not know, in whatever case it was typed.
	f := must(db.Search(ctx, graph.Query{Terms: []graph.Term{{Key: "NAME", Op: graph.OpContains, Value: "hub", AnyCase: true}}}, 10))(t)
	if len(f.Vertices) != 1 {
		t.Errorf("NAME:hub found %d", len(f.Vertices))
	}
	if f := must(db.Search(ctx, graph.Query{Terms: []graph.Term{{Key: "N", Op: graph.OpMore, Value: "3", AnyCase: true}}}, 10))(t); len(f.Vertices) != 3 {
		t.Errorf("N:>3 found %d", len(f.Vertices))
	}
}

func TestCheckKnowsAWrongSource(t *testing.T) {
	db, ctx := testDB(t)
	if err := db.Check(ctx); err != nil {
		t.Fatal(err)
	}
	wrong := New(Config{URL: db.cfg.URL, TraversalSource: "nope", Timeout: 10 * time.Second})
	defer wrong.Close()
	if err := wrong.Check(ctx); err == nil || !strings.Contains(err.Error(), "nope") {
		t.Errorf("source nope: %v", err)
	}
}

func TestSlowQueriesTimeOut(t *testing.T) {
	db, _ := testDB(t)
	slow := New(Config{URL: db.cfg.URL, TraversalSource: "g", Timeout: 200 * time.Millisecond})
	defer slow.Close()
	if _, err := slow.Script(t.Context(), "Thread.sleep(3000); 1", true, 10); !errors.Is(err, ErrTimeout) {
		t.Errorf("a slow script: %v", err)
	}
}

func TestScript(t *testing.T) {
	db, ctx := testDB(t)
	r := must(db.Script(ctx, "(1..5000)", true, 10))(t)
	if len(r.Items) != 10 || r.Total != 5000 || !r.Truncated {
		t.Errorf("got %d of %d", len(r.Items), r.Total)
	}
	_, err := db.Script(ctx, "g.V().nope()", true, 10)
	if err == nil || !strings.Contains(err.Error(), "nope") || strings.Contains(err.Error(), "stackTrace") {
		t.Errorf("unhelpful error: %v", err)
	}
}

func TestTraversalsAreNoScripts(t *testing.T) {
	db, ctx := testDB(t)
	for _, q := range []string{
		"g.addV('person').property('name', 'Ada ${1 + 1}')",
		"g.V().hasLabel('person').valueMap(true).limit(20)", "g.V().groupCount().by(label)", "g.V().not(both())", // as the console suggests
	} {
		if r := must(db.Script(ctx, q, false, 10))(t); r.Total != 1 {
			t.Errorf("%s: %d results", q, r.Total)
		}
	}
	if r := script(t, db, "g.V().values('name')"); r.Items[0].V != "Ada ${1 + 1}" {
		t.Errorf("the text was run: %v", r.Items[0].V)
	}
	for _, q := range []string{
		"1 + 1", "'id'.execute().text", "System.getenv()", "g.getGraph()", "graph", "traversal",
		"g.V().map{'id'.execute().text}", "g.V().has('name', 'id'.execute().text)", "\"${'id'.execute().text}\"",
		"g.V(); 'id'.execute()", "g.V())\n'id'.execute()//",
	} {
		if r, err := db.Script(ctx, q, false, 10); err == nil {
			t.Errorf("%s was run: %+v", q, r.Items)
		}
	}
}

// Somebody saves between our read and our write. The write must notice, not
// save over them or leave both values behind.
func TestEditRace(t *testing.T) {
	db, ctx := testDB(t)
	v := must(db.CreateVertex(ctx, &graph.Vertex{Label: "p", Props: []graph.Prop{
		{Key: "age", Value: int64(5)}, {Key: "tag", Value: "a"}, {Key: "tag", Value: "b"},
	}}))(t)
	// Each case must reach the save, or what it tests did not happen.
	happened := func() {
		t.Helper()
		if db.beforeSave != nil {
			t.Fatal("the edit ended before the save, so nothing changed meanwhile")
		}
	}
	meanwhile := func(q string) {
		t.Helper()
		happened() // the case before
		db.beforeSave = func() {
			db.beforeSave = nil
			script(t, db, q)
		}
	}

	meanwhile("g.V().property(single,'age',6L)")
	change := &graph.Change{ID: v.ID, Base: v.Props, Want: []graph.Prop{{Key: "age", Value: int64(7)}, v.Props[1], v.Props[2]}}
	var c *graph.Conflict
	if _, err := db.UpdateVertex(ctx, change); !errors.As(err, &c) || !slices.Equal(c.Keys, []string{"age"}) {
		t.Fatalf("wanted a conflict on age, got %v", err)
	}

	v = must(db.UpdateVertex(ctx, &graph.Change{ID: v.ID, Base: v.Props, Want: v.Props}))(t)
	meanwhile("g.V().properties('tag').hasValue('b').drop()")
	want := []graph.Prop{v.Props[0], v.Props[1], v.Props[2], {Key: "tag", Value: "c"}}
	if _, err := db.UpdateVertex(ctx, &graph.Change{ID: v.ID, Base: v.Props, Want: want}); !errors.As(err, &c) {
		t.Fatalf("wanted a conflict on tag, got %v", err)
	}
	if tags := find(must(db.Load(ctx, 10))(t).Vertices[0].Props, "tag"); !slices.Equal(tags, []any{"a"}) {
		t.Errorf("tags %v", tags)
	}

	cur := must(db.Load(ctx, 10))(t).Vertices[0]
	meanwhile("g.V().property(single,'age',6L)")
	got := must(db.UpdateVertex(ctx, &graph.Change{ID: v.ID, Base: cur.Props, Want: append(slices.Clone(cur.Props), graph.Prop{Key: "new", Value: "x"})}))(t)
	if find(got.Props, "new")[0] != "x" {
		t.Errorf("a write to another key blocked the save: %+v", got.Props)
	}

	// The same value written again meanwhile is no conflict: the edit is checked again and saved.
	cur = got
	age := slices.IndexFunc(cur.Props, func(p graph.Prop) bool { return p.Key == "age" })
	meanwhile("g.V().property(single,'age',6L)")
	same := slices.Clone(cur.Props)
	same[age].Value = int64(8)
	got = must(db.UpdateVertex(ctx, &graph.Change{ID: v.ID, Base: cur.Props, Want: same}))(t)
	if find(got.Props, "age")[0] != int64(8) {
		t.Errorf("the edit was not saved after the same value was written meanwhile: %+v", got.Props)
	}

	b := must(db.CreateVertex(ctx, &graph.Vertex{Label: "p"}))(t)
	e := must(db.CreateEdge(ctx, &graph.Edge{Label: "knows", Out: v.ID, In: b.ID, Props: []graph.Prop{{Key: "w", Value: int32(1)}}}))(t)
	meanwhile("g.E().property('w',2)")
	if _, err := db.UpdateEdge(ctx, &graph.Change{ID: e.ID, Base: e.Props, Want: []graph.Prop{{Key: "w", Value: int32(3)}}}); !errors.As(err, &c) {
		t.Fatalf("wanted a conflict on the edge, got %v", err)
	}
	now, ok := c.Current.(*graph.Edge)
	if !ok {
		t.Fatalf("the conflict holds %T", c.Current)
	}
	e = must(db.UpdateEdge(ctx, &graph.Change{ID: e.ID, Base: now.Props, Want: []graph.Prop{{Key: "w", Value: int32(4)}}}))(t)
	meanwhile("g.E().properties('w').drop()")
	if _, err := db.UpdateEdge(ctx, &graph.Change{ID: e.ID, Base: e.Props, Want: []graph.Prop{{Key: "w", Value: int32(3)}}}); !errors.As(err, &c) {
		t.Fatalf("wanted a conflict on the edge, got %v", err)
	}
	happened()

	// NaN equals nothing, not even itself, so it cannot be compared: it must still be editable.
	nan := must(db.CreateEdge(ctx, &graph.Edge{Label: "knows", Out: v.ID, In: b.ID, Props: []graph.Prop{{Key: "w", Value: math.NaN()}, {Key: "f", Value: float32(math.NaN())}}}))(t)
	got2 := must(db.UpdateEdge(ctx, &graph.Change{ID: nan.ID, Base: nan.Props, Want: []graph.Prop{{Key: "w", Value: "x"}}}))(t)
	if len(got2.Props) != 1 || got2.Props[0].Value != "x" {
		t.Errorf("an edge with NaN: %+v", got2.Props)
	}
}
