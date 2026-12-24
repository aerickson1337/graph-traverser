package gremlin

import (
	"bytes"
	"context"
	"fmt"
	"strings"
	"testing"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/graph"
	"github.com/aerickson1337/graph-traverser/internal/graphson"
)

func size(t *testing.T, db *DB) [2]int {
	t.Helper()
	all := must(db.All(t.Context()))(t)
	return [2]int{len(all.Vertices), len(all.Edges)}
}

func TestExportImport(t *testing.T) {
	db, ctx := testDB(t)
	script(t, db, "a = g.addV('p').property('name','ann','since',3).property(list,'tag','x').property(list,'tag','y').property('n',5L).next(); b = g.addV('p').next(); g.V(a.id()).addE('knows').to(__.V(b.id())).property('w',0.5d).iterate()")
	var file bytes.Buffer
	if err := graphson.Write(&file, must(db.All(ctx))(t)); err != nil {
		t.Fatal(err)
	}
	in := must(graphson.Read(&file))(t)
	if err := db.Import(ctx, in, ImportOptions{}); err == nil || !strings.Contains(err.Error(), "already in use") {
		t.Errorf("wanted an id clash, got %v", err)
	}
	if err := db.Import(ctx, in, ImportOptions{Replace: true}); err != nil {
		t.Fatal(err)
	}
	if got := size(t, db); got != [2]int{2, 1} {
		t.Fatalf("after replace: %v", got)
	}
	r := script(t, db, "g.V().has('name','ann').has('n',5L).where(properties('name').has('since',3)).where(out('knows')).values('tag')")
	if len(r.Items) != 2 {
		t.Errorf("the replaced graph differs: %+v", r.Items)
	}
	if err := db.Import(ctx, in, ImportOptions{NewIDs: true}); err != nil {
		t.Fatal(err)
	}
	if got := size(t, db); got != [2]int{4, 2} {
		t.Errorf("after adding: %v", got)
	}
}

// A failed import must leave everything as it was, on any graph.
func TestFailedImport(t *testing.T) {
	db, ctx := testDB(t)
	script(t, db, "g.addV('old').as('a').addV('old').addE('to').from('a').iterate()")
	old := must(db.All(ctx))(t)
	for _, replace := range []bool{false, true} {
		for _, newIDs := range []bool{false, true} {
			in := &graph.Elements{}
			like := old.Vertices[0].ID
			for n := range 60 { // enough for several batches
				in.Vertices = append(in.Vertices, &graph.Vertex{ID: freshID(like, n), Label: "new"})
			}
			in.Edges = []*graph.Edge{{Label: "ok", Out: in.Vertices[0].ID, In: in.Vertices[1].ID}, {Label: "broken", Out: in.Vertices[0].ID, In: freshID(like, 999)}}
			opt := ImportOptions{Replace: replace, NewIDs: newIDs}
			if err := db.Import(ctx, in, opt); err == nil {
				t.Fatalf("%+v: a broken import went through", opt)
			}
			if got := size(t, db); got != [2]int{2, 1} {
				t.Errorf("%+v: a failed import left %v", opt, got)
			}
		}
	}
}

// New vertices get an id on any graph. The one to run this against is a
// TinkerTransactionGraph with edgeIdManager=UUID, vertexPropertyIdManager=UUID and
// no vertexIdManager, or LONG, which cannot make up ids for vertices itself.
func TestNewVerticesGetIDs(t *testing.T) {
	db, ctx := testDB(t)
	v := must(db.CreateVertex(ctx, &graph.Vertex{Label: "one", Props: []graph.Prop{{Key: "name", Value: "x"}}}))(t)
	if v == nil || v.ID == nil {
		t.Fatalf("got %+v", v)
	}
	in := &graph.Elements{}
	for n := range 60 {
		in.Vertices = append(in.Vertices, &graph.Vertex{ID: int64(n), Label: "many", Props: []graph.Prop{{Key: "n", Value: int64(n)}}})
		in.Edges = append(in.Edges, &graph.Edge{ID: int64(n), Label: "next", Out: int64(n), In: int64((n + 1) % 60)})
	}
	for _, replace := range []bool{false, true} {
		if err := db.Import(ctx, in, ImportOptions{NewIDs: true, Replace: replace}); err != nil {
			t.Fatalf("replace %v: %v", replace, err)
		}
	}
	all := must(db.All(ctx))(t)
	n := map[string]int64{}
	for _, v := range all.Vertices {
		n[graph.Key(v.ID)], _ = v.Props[0].Value.(int64)
	}
	for _, e := range all.Edges {
		if from, to := n[graph.Key(e.Out)], n[graph.Key(e.In)]; to != (from+1)%60 {
			t.Errorf("an edge goes from %d to %d", from, to)
		}
	}
	if got := size(t, db); got != [2]int{60, 60} {
		t.Errorf("got %v", got)
	}
}

// freshID makes up an id of the kind that the graph uses.
func freshID(like any, n int) any {
	if _, ok := like.(int64); ok {
		return int64(1_000_000 + n)
	}
	id, err := graph.ParseScalar("uuid", fmt.Sprintf("00000000-0000-4000-8000-%012d", n))
	if err != nil {
		panic(err)
	}
	return id
}

// The time limit is for one step, or a large import could not finish. It used to
// be for all of it, and the old graph was put back while the new one kept coming.
func TestLongWork(t *testing.T) {
	const limit = 100 * time.Millisecond
	steps := 0
	work := func(n int, pause time.Duration) error {
		steps = 0
		_, err := withTimeout(context.Background(), limit, func(step func() error) (any, error) {
			for range n {
				time.Sleep(pause)
				if err := step(); err != nil {
					return nil, err
				}
				steps++
			}
			return nil, nil
		})
		return err
	}
	if err := work(8, limit/4); err != nil || steps != 8 {
		t.Errorf("stopped after %d steps: %v", steps, err)
	}
	if err := work(3, 3*limit); err == nil {
		t.Error("a step that hangs was waited for")
	}
	time.Sleep(4 * limit)
	if steps != 0 {
		t.Errorf("work went on for %d steps after it was given up", steps)
	}
}
