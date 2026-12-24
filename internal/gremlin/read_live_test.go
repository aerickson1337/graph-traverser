package gremlin

import (
	"testing"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// Read may not change the graph, in any of the ways there are to try.
func TestReadOnlyReads(t *testing.T) {
	db, ctx := testDB(t)
	script(t, db, "g.addV('p').property('name','ann').as('a').addV('p').property('name','ben').addE('knows').from('a').iterate()")
	if r := must(db.Read(ctx, "g.V().hasLabel('p').order().by('name').values('name')", 1))(t); r.Total != 2 || len(r.Items) != 1 || r.Items[0].V != "ann" {
		t.Errorf("got %+v", r)
	}
	before := size(t, db)
	for _, q := range []string{
		"g.addV('evil')", "g.V().drop()", "g.V().property('x',1)", "g.V().addE('evil').to(__.V())", "g.mergeV([(T.label):'evil'])",
		"g.V().sideEffect(__.addV('evil'))", "g.V().coalesce(__.property('x',1),__.identity())", "g.inject(1).union(__.addV('evil'))",
		"g.V().drop().iterate()", "g.addV('evil').next()", "g.withoutStrategies(ReadOnlyStrategy).addV('evil')",
		"g.withStrategies(ReadOnlyStrategy).addV('evil')", "g.withComputer().V().property('x',1)", "g.tx().commit()", "g.tx().rollback()",
		"g.io('/tmp/evil.json').write()", "g.call('x')", "System.exit(1)", "graph.addVertex()", "1 + 1", "g.V(); g.addV('evil')",
	} {
		if r, err := db.Read(ctx, q, 10); err == nil {
			t.Errorf("%s was accepted: %+v", q, r)
		}
	}
	if got := size(t, db); got != before {
		t.Errorf("the graph went from %v to %v", before, got)
	}
	if r := script(t, db, "g.V().has('x').count()"); r.Items[0].V != "0" {
		t.Errorf("a property was written: %+v", r.Items)
	}
}

func TestSearchForSeveralWords(t *testing.T) {
	db, ctx := testDB(t)
	script(t, db, "g.addV('tea').property('name','Assam').iterate(); g.addV('tea').property('name','Darjeeling').iterate(); g.addV('order').property('note','Assam').iterate()")
	f := must(db.Search(ctx, graph.Query{Words: []string{"TEA", "assam"}}, 10))(t)
	if len(f.Vertices) != 1 {
		t.Errorf("found %d", len(f.Vertices))
	}
}
