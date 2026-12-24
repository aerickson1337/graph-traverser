package gremlin

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"slices"
	"strings"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// ImportOptions controls Import.
type ImportOptions struct {
	Replace bool // delete the current graph first
	NewIDs  bool // let the graph assign ids instead of keeping those given
}

const (
	writeBatch = 25  // elements added per traversal
	checkBatch = 500 // ids looked up per traversal
)

// Import adds elements to the graph. If it fails, the graph is as it was before.
func (db *DB) Import(ctx context.Context, in *graph.Elements, opt ImportOptions) error {
	err := db.add(ctx, in, opt)
	if !opt.NewIDs {
		return explainIDs(err)
	}
	return err
}

func (db *DB) add(ctx context.Context, in *graph.Elements, opt ImportOptions) error {
	// From here on, a closed browser tab must not stop the work halfway.
	ctx = context.WithoutCancel(ctx)
	if opt.Replace {
		return db.replace(ctx, in, opt.NewIDs)
	}
	if !opt.NewIDs {
		if err := db.checkFree(ctx, in); err != nil {
			return err
		}
	}
	added, err := db.store(ctx, in, opt.NewIDs)
	if err == nil || len(added) == 0 {
		return err
	}
	if undoErr := db.remove(ctx, added); undoErr != nil {
		return fmt.Errorf("the import failed (%w), and part of it may still be in the graph (%w)", err, undoErr)
	}
	return fmt.Errorf("the import failed and was undone: %w", err)
}

// replace deletes the old graph in a step of its own, because
// TinkerTransactionGraph refuses to delete an id and add it again in the same
// transaction. If the import then fails, the old graph is put back.
func (db *DB) replace(ctx context.Context, in *graph.Elements, newIDs bool) error {
	old, err := db.All(ctx)
	if err != nil {
		return err
	}
	if keys := opaqueKeys(old); len(keys) > 0 {
		return fmt.Errorf("the graph has values in %s that the viewer cannot read, so it could not put the graph back if the import failed. "+
			"Delete the graph yourself first, with g.V().drop() in the console", strings.Join(keys, ", "))
	}
	if clearErr := db.clear(ctx); clearErr != nil {
		return clearErr
	}
	if _, err = db.store(ctx, in, newIDs); err == nil {
		return nil
	}
	back := db.clear(ctx)
	if back == nil {
		_, back = db.store(ctx, old, false)
	}
	if back != nil {
		return fmt.Errorf("the import failed (%w), and the previous graph could not be put back (%w)", err, back)
	}
	return fmt.Errorf("the import failed and the previous graph was put back: %w", err)
}

func opaqueKeys(in *graph.Elements) []string {
	keys := map[string]bool{}
	look := func(props []graph.Prop) {
		for _, p := range props {
			if graph.Encode(p.Value).T == "other" {
				keys[p.Key] = true
			}
		}
	}
	for _, v := range in.Vertices {
		look(v.Props)
	}
	for _, e := range in.Edges {
		look(e.Props)
	}
	return slices.Sorted(maps.Keys(keys))
}

func (db *DB) clear(ctx context.Context) error {
	return run(ctx, db, func(s *session) error { return <-s.g.V().Drop().Iterate() })
}

// store writes everything, in one transaction if the graph has them. If it has
// none, a failure leaves something behind: the vertices returned with the error.
func (db *DB) store(ctx context.Context, in *graph.Elements, newIDs bool) (left []any, err error) {
	left, err = db.storeOnce(ctx, in, newIDs)
	if !newIDs || len(left) > 0 {
		return left, err
	}
	err = db.withIDs(ctx, err, func(newID func() any) error {
		var failed error
		left, failed = db.storeOnce(ctx, renumbered(in, newID), false)
		return failed
	})
	return left, err
}

func (db *DB) storeOnce(ctx context.Context, in *graph.Elements, newIDs bool) (left []any, err error) {
	tx, err := db.Transactions(ctx)
	if err != nil {
		return nil, err
	}
	l := &loader{in: in, newIDs: newIDs, ids: make(map[string]any, len(in.Vertices))}
	err = run(ctx, db, func(s *session) error {
		if tx {
			return db.inTx(s.g, func(g *source) error { return l.run(&session{g: g, step: s.step}) })
		}
		return l.run(s)
	})
	if err != nil && !tx {
		left = slices.Collect(maps.Values(l.ids))
	}
	return left, err
}

// remove deletes vertices, and with them their edges.
func (db *DB) remove(ctx context.Context, vertices []any) error {
	return run(ctx, db, func(s *session) error {
		for list := range slices.Chunk(vertices, checkBatch) {
			if err := errors.Join(<-s.g.V(list...).Drop().Iterate(), s.step()); err != nil {
				return err
			}
		}
		return nil
	})
}

// checkFree makes sure that no id is in use.
func (db *DB) checkFree(ctx context.Context, in *graph.Elements) error {
	var edges []any
	for _, e := range in.Edges {
		if e.ID != nil {
			edges = append(edges, e.ID)
		}
	}
	_, err := read(ctx, db, func(s *session) (any, error) {
		if err := s.noneExist("vertex", graph.IDs(in.Vertices), func(list []any) *gremlingo.GraphTraversal { return s.g.V(list...) }); err != nil {
			return nil, err
		}
		return nil, s.noneExist("edge", edges, func(list []any) *gremlingo.GraphTraversal { return s.g.E(list...) })
	})
	return err
}

func (s *session) noneExist(kind string, ids []any, find func([]any) *gremlingo.GraphTraversal) error {
	for list := range slices.Chunk(ids, checkBatch) {
		n, err := count(find(list).Count())
		if err == nil && n > 0 {
			err = fmt.Errorf("some %s ids in the file are already in use: replace the graph or assign new ids", kind)
		}
		if failed := errors.Join(err, s.step()); failed != nil {
			return failed
		}
	}
	return nil
}

// loader adds elements in batches, and knows which id each vertex got.
type loader struct {
	in     *graph.Elements
	newIDs bool
	ids    map[string]any // by the key of the id in the file
}

func (l *loader) run(s *session) error {
	add := l.addVertices
	if l.newIDs {
		add = l.addRenumbered
	}
	if err := add(s); err != nil {
		return err
	}
	return l.addEdges(s)
}

func (l *loader) addVertices(s *session) error {
	for list := range slices.Chunk(l.in.Vertices, writeBatch) {
		t := s.g.AddV(list[0].Label)
		for i, v := range list {
			if i > 0 {
				t = t.AddV(v.Label)
			}
			t = addVertex(t, v, true)
			l.ids[graph.Key(v.ID)] = v.ID // before it is there, since a batch can fail halfway
		}
		if err := <-t.Iterate(); err != nil {
			return err
		}
		if err := s.step(); err != nil {
			return err
		}
	}
	return nil
}

func (l *loader) addRenumbered(s *session) error {
	for _, v := range l.in.Vertices {
		r, err := addVertex(s.g.AddV(v.Label), v, false).Id().Next()
		if err != nil {
			return fmt.Errorf("vertex %v: %w", v.ID, cleanError(err))
		}
		l.ids[graph.Key(v.ID)] = r.Data
		if err := s.step(); err != nil {
			return err
		}
	}
	return nil
}

func (l *loader) addEdges(s *session) error {
	end := func(id any) any {
		if now, ok := l.ids[graph.Key(id)]; ok {
			return now
		}
		return id
	}
	for list := range slices.Chunk(l.in.Edges, writeBatch) {
		t := s.g.AddE(list[0].Label)
		for i, e := range list {
			if i > 0 {
				t = t.AddE(e.Label)
			}
			t = setEdgeProps(t.From(anon.V(end(e.Out))).To(anon.V(end(e.In))), e, !l.newIDs)
		}
		if err := <-t.Iterate(); err != nil {
			return err
		}
		if err := s.step(); err != nil {
			return err
		}
	}
	return nil
}
