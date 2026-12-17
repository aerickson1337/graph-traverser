package graph

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"reflect"
	"slices"
	"sort"
	"strings"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"
)

// Prop is one property value. ID and Meta are only set on vertex properties.
type Prop struct {
	ID    any
	Key   string
	Value any
	Meta  []Prop
}

// Vertex is a vertex with all its properties.
type Vertex struct {
	ID    any
	Label string
	Props []Prop
}

// Edge is an edge with all its properties.
type Edge struct {
	ID      any
	Label   string
	Out, In any
	Props   []Prop
}

type jsonProp struct {
	ID    *Value     `json:"id,omitempty"`
	Key   string     `json:"key"`
	Value Value      `json:"value"`
	Meta  []jsonProp `json:"meta,omitempty"`
}

func encodeProps(in []Prop) []jsonProp {
	out := make([]jsonProp, len(in))
	for i, p := range in {
		out[i] = jsonProp{Key: p.Key, Value: Encode(p.Value), Meta: encodeProps(p.Meta)}
		if p.ID != nil {
			id := Encode(p.ID)
			out[i].ID = &id
		}
	}
	return out
}

// UnmarshalJSON reads the same form that elements are sent in.
func (p *Prop) UnmarshalJSON(b []byte) error {
	var in struct {
		ID    json.RawMessage `json:"id"`
		Key   string          `json:"key"`
		Value json.RawMessage `json:"value"`
		Meta  []Prop          `json:"meta"`
	}
	err := json.Unmarshal(b, &in)
	if err != nil {
		return err
	}
	if in.Key = strings.TrimSpace(in.Key); in.Key == "" {
		return fmt.Errorf("every property needs a name")
	}
	p.Key, p.Meta = in.Key, in.Meta
	if len(in.ID) > 0 {
		if p.ID, err = Decode(in.ID); err != nil {
			return err
		}
	}
	if p.Value, err = Decode(in.Value); err != nil {
		return fmt.Errorf("%s: %w", in.Key, err)
	}
	return nil
}

// MarshalJSON implements json.Marshaler.
func (v *Vertex) MarshalJSON() ([]byte, error) {
	return json.Marshal(map[string]any{"id": Encode(v.ID), "label": v.Label, "props": encodeProps(v.Props)})
}

// MarshalJSON implements json.Marshaler.
func (e *Edge) MarshalJSON() ([]byte, error) {
	return json.Marshal(map[string]any{
		"id": Encode(e.ID), "label": e.Label,
		"out": Encode(e.Out), "in": Encode(e.In), "props": encodeProps(e.Props),
	})
}

func sortProps(props []Prop) {
	sort.SliceStable(props, func(i, j int) bool { return props[i].Key < props[j].Key })
}

// Snapshot is a set of vertices and the edges between them.
type Snapshot struct {
	Vertices  []*Vertex `json:"vertices"`
	Edges     []*Edge   `json:"edges"`
	Truncated bool      `json:"truncated"` // there are more vertices than these
	EdgesCut  bool      `json:"edgesCut"`  // there are more edges between them than maxEdges
}

// maxEdges is the same for every way of loading, or refreshing would seem to add
// and remove edges that were there all along.
const maxEdges = 20000

var anon = gremlingo.T__

func projectVertex(t *gremlingo.GraphTraversal) *gremlingo.GraphTraversal {
	return t.Project("id", "label", "props").By(gremlingo.T.Id).By(gremlingo.T.Label).By(
		anon.Properties().Project("id", "key", "value", "meta").
			By(gremlingo.T.Id).By(gremlingo.T.Key).By(gremlingo.T.Value).By(anon.ValueMap()).Fold())
}

func projectEdge(t *gremlingo.GraphTraversal) *gremlingo.GraphTraversal {
	return t.Project("id", "label", "out", "in", "props").By(gremlingo.T.Id).By(gremlingo.T.Label).
		By(anon.OutV().Id()).By(anon.InV().Id()).By(anon.ValueMap())
}

func mapProps(in any) []Prop {
	m, _ := in.(map[any]any)
	out := make([]Prop, 0, len(m))
	for k, v := range m {
		out = append(out, Prop{Key: fmt.Sprint(k), Value: v})
	}
	sortProps(out)
	return out
}

func fetchVertices(t *gremlingo.GraphTraversal) ([]*Vertex, error) {
	rows, err := projectVertex(t).ToList()
	if err != nil {
		return nil, err
	}
	out := make([]*Vertex, 0, len(rows))
	for _, r := range rows {
		m, ok := r.Data.(map[any]any)
		if !ok {
			return nil, fmt.Errorf("unexpected vertex form %T", r.Data)
		}
		v := &Vertex{ID: m["id"], Label: fmt.Sprint(m["label"])}
		props, _ := m["props"].([]any)
		for _, item := range props {
			p, _ := item.(map[any]any)
			v.Props = append(v.Props, Prop{ID: p["id"], Key: fmt.Sprint(p["key"]), Value: p["value"], Meta: mapProps(p["meta"])})
		}
		sortProps(v.Props)
		out = append(out, v)
	}
	return out, nil
}

func fetchEdges(t *gremlingo.GraphTraversal) ([]*Edge, error) {
	rows, err := projectEdge(t).ToList()
	if err != nil {
		return nil, err
	}
	out := make([]*Edge, 0, len(rows))
	for _, r := range rows {
		m, ok := r.Data.(map[any]any)
		if !ok {
			return nil, fmt.Errorf("unexpected edge form %T", r.Data)
		}
		out = append(out, &Edge{ID: m["id"], Label: fmt.Sprint(m["label"]), Out: m["out"], In: m["in"], Props: mapProps(m["props"])})
	}
	return out, nil
}

// between keeps the edges whose ends are both present. Vertices and edges come
// from two queries, so the graph may change in between.
func between(vertices []*Vertex, edges []*Edge) []*Edge {
	known := make(map[string]bool, len(vertices))
	for _, v := range vertices {
		known[Encode(v.ID).Key()] = true
	}
	out := make([]*Edge, 0, len(edges))
	for _, e := range edges {
		if known[Encode(e.Out).Key()] && known[Encode(e.In).Key()] {
			out = append(out, e)
		}
	}
	return out
}

func ids(vertices []*Vertex) []any {
	out := make([]any, len(vertices))
	for i, v := range vertices {
		out[i] = v.ID
	}
	return out
}

// Load reads the graph, up to limit vertices.
func (db *DB) Load(ctx context.Context, limit int) (*Snapshot, error) {
	return read(ctx, db, func(g *gremlingo.GraphTraversalSource) (*Snapshot, error) {
		vertices, err := fetchVertices(g.V().Limit(limit + 1))
		if err != nil {
			return nil, err
		}
		if len(vertices) > limit {
			return edgesAmong(g, vertices[:limit], true)
		}
		edges, err := fetchEdges(g.E().Limit(maxEdges + 1))
		if err != nil {
			return nil, err
		}
		return snapshot(vertices, edges, false), nil
	})
}

func snapshot(vertices []*Vertex, edges []*Edge, truncated bool) *Snapshot {
	cut := len(edges) > maxEdges
	if cut {
		edges = edges[:maxEdges]
	}
	return &Snapshot{notNil(vertices), between(vertices, edges), truncated, cut}
}

func notNil(v []*Vertex) []*Vertex {
	if v == nil {
		return []*Vertex{}
	}
	return v
}

func edgesAmong(g *gremlingo.GraphTraversalSource, vertices []*Vertex, truncated bool) (*Snapshot, error) {
	if len(vertices) == 0 {
		return snapshot(nil, nil, truncated), nil
	}
	all := ids(vertices)
	edges, err := fetchEdges(g.V(all...).OutE().Where(anon.InV().HasId(gremlingo.P.Within(all...))).Limit(maxEdges + 1))
	if err != nil {
		return nil, err
	}
	return snapshot(vertices, edges, truncated), nil
}

// Subgraph reads the given vertices and the edges among them. With expand set it
// also adds that vertex's neighbors, up to limit of them. They go first, so that
// if there are too many edges for all, the ones just asked for are there.
func (db *DB) Subgraph(ctx context.Context, want []any, expand any, limit int) (*Snapshot, error) {
	return read(ctx, db, func(g *gremlingo.GraphTraversalSource) (*Snapshot, error) {
		var all []any
		truncated := false
		if expand != nil {
			rows, err := g.V(expand).Both().Dedup().Limit(limit + 1).Id().ToList()
			if err != nil {
				return nil, err
			}
			if truncated = len(rows) > limit; truncated {
				rows = rows[:limit]
			}
			all = append(all, expand)
			for _, r := range rows {
				all = append(all, r.Data)
			}
		}
		all = append(all, want...)
		if len(all) == 0 { // g.V() without ids would mean every vertex
			return snapshot(nil, nil, false), nil
		}
		vertices, err := fetchVertices(g.V(all...).Dedup())
		if err != nil {
			return nil, err
		}
		return edgesAmong(g, vertices, truncated)
	})
}

// Found is what a search turned up. Ends holds the vertices that Edges connect.
type Found struct {
	Vertices []*Vertex `json:"vertices"`
	Edges    []*Edge   `json:"edges"`
	Ends     []*Vertex `json:"ends"`
}

// Search finds elements whose label, id, or any property's name or value
// contains text, up to limit vertices and as many edges.
func (db *DB) Search(ctx context.Context, text string, limit int) (*Found, error) {
	return read(ctx, db, func(g *gremlingo.GraphTraversalSource) (*Found, error) {
		has := gremlingo.TextP.Containing(strings.ToLower(text))
		matching := func(t *gremlingo.GraphTraversal) *gremlingo.GraphTraversal {
			return t.Or(
				anon.Label().ToLower().Is(has),
				anon.Id().AsString().ToLower().Is(has),
				anon.Properties().Value().AsString().ToLower().Is(has),
				anon.Properties().Key().ToLower().Is(has),
			).Limit(limit)
		}
		out := &Found{Ends: []*Vertex{}}
		var err error
		if out.Vertices, err = fetchVertices(matching(g.V())); err != nil {
			return nil, err
		}
		if out.Edges, err = fetchEdges(matching(g.E())); err != nil || len(out.Edges) == 0 {
			return out, err
		}
		ends := make([]any, 0, 2*len(out.Edges))
		for _, e := range out.Edges {
			ends = append(ends, e.Out, e.In)
		}
		out.Ends, err = fetchVertices(g.V(ends...).Dedup())
		return out, err
	})
}

// CreateVertex adds a vertex. A nil ID lets the graph choose one.
func (db *DB) CreateVertex(ctx context.Context, v *Vertex) (*Vertex, error) {
	return write(ctx, db, func(g *gremlingo.GraphTraversalSource) (*Vertex, error) {
		return one(fetchVertices(addVertex(g.AddV(v.Label), v, true)))
	})
}

func addVertex(t *gremlingo.GraphTraversal, v *Vertex, withID bool) *gremlingo.GraphTraversal {
	if withID && v.ID != nil {
		t = t.Property(gremlingo.T.Id, v.ID)
	}
	count := map[string]int{}
	for _, p := range v.Props {
		count[p.Key]++
	}
	for _, p := range v.Props {
		t = setVertexProp(t, p, count[p.Key] > 1)
	}
	return t
}

func setVertexProp(t *gremlingo.GraphTraversal, p Prop, multi bool) *gremlingo.GraphTraversal {
	args := []any{gremlingo.Cardinality.Single, p.Key, p.Value}
	if multi {
		args[0] = gremlingo.Cardinality.List
	}
	for _, m := range p.Meta {
		args = append(args, m.Key, m.Value)
	}
	return t.Property(args...)
}

// CreateEdge adds an edge between two existing vertices.
func (db *DB) CreateEdge(ctx context.Context, e *Edge) (*Edge, error) {
	return write(ctx, db, func(g *gremlingo.GraphTraversalSource) (*Edge, error) {
		t := g.V(e.Out).AddE(e.Label).To(anon.V(e.In))
		return one(fetchEdges(setEdgeProps(t, e, true)))
	})
}

func setEdgeProps(t *gremlingo.GraphTraversal, e *Edge, withID bool) *gremlingo.GraphTraversal {
	if withID && e.ID != nil {
		t = t.Property(gremlingo.T.Id, e.ID)
	}
	for _, p := range e.Props {
		t = t.Property(p.Key, p.Value)
	}
	return t
}

func one[T any](list []*T, err error) (*T, error) {
	if err != nil {
		return nil, err
	}
	if len(list) == 0 {
		return nil, ErrNotFound
	}
	return list[0], nil
}

// Conflict reports properties that changed in the graph after the editor read them.
type Conflict struct {
	Keys    []string
	Current any
}

func (c *Conflict) Error() string {
	return strings.Join(c.Keys, ", ") + " changed in the graph since you opened it"
}

// Change is an edit of one element: what the editor saw, and what it should become.
type Change struct {
	ID    any
	Base  []Prop
	Want  []Prop
	Force bool // save even if an edited property changed in the meantime
}

func byKey(props []Prop) map[string][]Prop {
	out := map[string][]Prop{}
	for _, p := range props {
		out[p.Key] = append(out[p.Key], p)
	}
	return out
}

func sameValue(a, b any) bool { return reflect.DeepEqual(Encode(a), Encode(b)) }

func sameProps(a, b []Prop) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if !sameValue(a[i].Value, b[i].Value) {
			return false
		}
	}
	return true
}

// touched lists the keys an edit changes and, of those, the ones that moved
// under it. Keys the editor left alone are never written, so a save does not
// undo what the application wrote to them.
func (c *Change) touched(current []Prop) (keys, conflicts []string) {
	base, want, now := byKey(c.Base), byKey(c.Want), byKey(current)
	all := map[string]bool{}
	for k := range base {
		all[k] = true
	}
	for k := range want {
		all[k] = true
	}
	for k := range all {
		if sameProps(base[k], want[k]) {
			continue
		}
		keys = append(keys, k)
		if !sameProps(base[k], now[k]) {
			conflicts = append(conflicts, k)
		}
	}
	sort.Strings(keys)
	sort.Strings(conflicts)
	return keys, conflicts
}

// check returns the keys to write, or a Conflict. now is the element itself.
func (c *Change) check(current []Prop, now any) ([]string, error) {
	keys, conflicts := c.touched(current)
	if len(conflicts) > 0 && !c.Force {
		return nil, &Conflict{conflicts, now}
	}
	return keys, nil
}

// plan works out how to turn the values of one key into others, leaving the ones
// that stay the same alone, so they keep their ids and meta-properties.
func plan(now, want []Prop) (drop, add []Prop) {
	if len(now) <= 1 && len(want) == 1 {
		return nil, want // writing a single value replaces the old one
	}
	old := make(map[string]Prop, len(now))
	for _, p := range now {
		old[Encode(p.ID).Key()] = p
	}
	for _, p := range want {
		id := Encode(p.ID).Key()
		if o, ok := old[id]; ok && sameValue(o.Value, p.Value) {
			delete(old, id)
			continue
		}
		add = append(add, p)
	}
	for _, p := range now {
		if _, ok := old[Encode(p.ID).Key()]; ok {
			drop = append(drop, p)
		}
	}
	return drop, add
}

// UpdateVertex applies an edit in a single traversal, which graphs with
// transactions commit or reject as a whole.
func (db *DB) UpdateVertex(ctx context.Context, c *Change) (*Vertex, error) {
	get := func(g *gremlingo.GraphTraversalSource) (*Vertex, error) { return one(fetchVertices(g.V(c.ID))) }
	current, err := read(ctx, db, get)
	if err != nil {
		return nil, err
	}
	keys, err := c.check(current.Props, current)
	if err != nil || len(keys) == 0 {
		return current, err
	}
	return write(ctx, db, func(g *gremlingo.GraphTraversalSource) (*Vertex, error) {
		t := g.V(c.ID)
		now, want := byKey(current.Props), byKey(c.Want)
		var adds []Prop
		for _, k := range keys {
			drop, add := plan(now[k], want[k])
			for _, p := range drop {
				t = t.SideEffect(anon.Properties(k).HasId(p.ID).Drop())
			}
			adds = append(adds, add...)
		}
		for _, p := range adds {
			t = setVertexProp(t, p, len(now[p.Key]) > 1 || len(want[p.Key]) > 1)
		}
		if _, err := t.Id().ToList(); err != nil {
			return nil, err
		}
		return get(g)
	})
}

// UpdateEdge is UpdateVertex for edges, whose properties hold one value each.
func (db *DB) UpdateEdge(ctx context.Context, c *Change) (*Edge, error) {
	want := byKey(c.Want)
	if len(want) < len(c.Want) {
		return nil, errors.New("an edge can hold only one value per property name")
	}
	get := func(g *gremlingo.GraphTraversalSource) (*Edge, error) { return one(fetchEdges(g.E(c.ID))) }
	current, err := read(ctx, db, get)
	if err != nil {
		return nil, err
	}
	keys, err := c.check(current.Props, current)
	if err != nil || len(keys) == 0 {
		return current, err
	}
	return write(ctx, db, func(g *gremlingo.GraphTraversalSource) (*Edge, error) {
		t := g.E(c.ID)
		for _, k := range keys {
			if list := want[k]; len(list) == 0 {
				t = t.SideEffect(anon.Properties(k).Drop())
			} else {
				t = t.Property(k, list[0].Value)
			}
		}
		if _, err := t.Id().ToList(); err != nil {
			return nil, err
		}
		return get(g)
	})
}

// CountEdges returns how many edges would go with these vertices.
func (db *DB) CountEdges(ctx context.Context, vertices []any) (int64, error) {
	if len(vertices) == 0 {
		return 0, nil
	}
	return read(ctx, db, func(g *gremlingo.GraphTraversalSource) (int64, error) {
		return count(g.V(vertices...).BothE().Dedup().Count())
	})
}

func count(t *gremlingo.GraphTraversal) (int64, error) {
	r, err := t.Next()
	if err != nil {
		return 0, err
	}
	return r.GetInt64()
}

// Delete removes edges and vertices. Deleting a vertex also deletes its edges.
func (db *DB) Delete(ctx context.Context, vertices, edges []any) error {
	_, err := write(ctx, db, func(g *gremlingo.GraphTraversalSource) (any, error) {
		// Never pass an empty list on: g.V().drop() would empty the graph.
		if len(edges) > 0 {
			if err := <-g.E(edges...).Drop().Iterate(); err != nil {
				return nil, err
			}
		}
		if len(vertices) > 0 {
			return nil, <-g.V(vertices...).Drop().Iterate()
		}
		return nil, nil
	})
	return err
}

// ImportOptions controls Import.
type ImportOptions struct {
	Replace bool // delete the current graph first
	NewIDs  bool // let the graph assign ids instead of keeping those in the file
}

// Import writes a parsed graph, in one transaction where the graph has them.
func (db *DB) Import(ctx context.Context, vertices []*Vertex, edges []*Edge, opt ImportOptions) error {
	if opt.Replace {
		return db.replace(ctx, vertices, edges, opt.NewIDs)
	}
	if !opt.NewIDs {
		if err := db.checkFree(ctx, vertices, edges); err != nil {
			return err
		}
	}
	return db.store(ctx, vertices, edges, opt.NewIDs)
}

// replace deletes the old graph in a step of its own, because
// TinkerTransactionGraph refuses to delete an id and add it again in the same
// transaction. If the import then fails, the old graph is put back.
func (db *DB) replace(ctx context.Context, vertices []*Vertex, edges []*Edge, newIDs bool) error {
	oldVertices, oldEdges, err := db.All(ctx)
	if err != nil {
		return err
	}
	// From here on, a closed browser tab must not stop the work halfway.
	ctx = context.WithoutCancel(ctx)
	if clearErr := db.clear(ctx); clearErr != nil {
		return clearErr
	}
	if err = db.store(ctx, vertices, edges, newIDs); err == nil {
		return nil
	}
	back := db.clear(ctx)
	if back == nil {
		back = db.store(ctx, oldVertices, oldEdges, false)
	}
	if back != nil {
		return fmt.Errorf("the import failed (%w), and the previous graph could not be put back (%w)", err, back)
	}
	return fmt.Errorf("the import failed and the previous graph was put back: %w", err)
}

func (db *DB) store(ctx context.Context, vertices []*Vertex, edges []*Edge, newIDs bool) error {
	tx, err := db.Transactions(ctx)
	if err != nil {
		return err
	}
	_, err = write(ctx, db, func(g *gremlingo.GraphTraversalSource) (any, error) {
		add := func(g *gremlingo.GraphTraversalSource) error { return load(g, vertices, edges, newIDs) }
		if tx {
			return nil, db.inTx(g, add)
		}
		return nil, add(g)
	})
	return err
}

func (db *DB) clear(ctx context.Context) error {
	_, err := write(ctx, db, func(g *gremlingo.GraphTraversalSource) (any, error) {
		return nil, <-g.V().Drop().Iterate()
	})
	return err
}

const (
	writeBatch = 25  // elements added per traversal
	checkBatch = 500 // ids looked up per traversal
)

// checkFree makes sure that no id in the file is in use.
func (db *DB) checkFree(ctx context.Context, vertices []*Vertex, edges []*Edge) error {
	edgeIDs := make([]any, 0, len(edges))
	for _, e := range edges {
		if e.ID != nil {
			edgeIDs = append(edgeIDs, e.ID)
		}
	}
	_, err := read(ctx, db, func(g *gremlingo.GraphTraversalSource) (any, error) {
		for list := range slices.Chunk(ids(vertices), checkBatch) {
			if err := noneExist(g.V(list...), "vertex"); err != nil {
				return nil, err
			}
		}
		for list := range slices.Chunk(edgeIDs, checkBatch) {
			if err := noneExist(g.E(list...), "edge"); err != nil {
				return nil, err
			}
		}
		return nil, nil
	})
	return err
}

func noneExist(t *gremlingo.GraphTraversal, kind string) error {
	n, err := count(t.Count())
	if err == nil && n > 0 {
		err = fmt.Errorf("some %s ids in the file are already in use: replace the graph or assign new ids", kind)
	}
	return err
}

func load(g *gremlingo.GraphTraversalSource, vertices []*Vertex, edges []*Edge, newIDs bool) error {
	resolve := func(id any) any { return id }
	if newIDs {
		assigned, err := loadRenumbered(g, vertices)
		if err != nil {
			return err
		}
		resolve = func(id any) any { return assigned[Encode(id).Key()] }
	} else if err := loadVertices(g, vertices); err != nil {
		return err
	}
	for list := range slices.Chunk(edges, writeBatch) {
		t := g.AddE(list[0].Label)
		for i, e := range list {
			if i > 0 {
				t = t.AddE(e.Label)
			}
			t = t.From(anon.V(resolve(e.Out))).To(anon.V(resolve(e.In)))
			t = setEdgeProps(t, e, !newIDs)
		}
		if err := <-t.Iterate(); err != nil {
			return err
		}
	}
	return nil
}

func loadVertices(g *gremlingo.GraphTraversalSource, vertices []*Vertex) error {
	for list := range slices.Chunk(vertices, writeBatch) {
		t := g.AddV(list[0].Label)
		for i, v := range list {
			if i > 0 {
				t = t.AddV(v.Label)
			}
			t = addVertex(t, v, true)
		}
		if err := <-t.Iterate(); err != nil {
			return err
		}
	}
	return nil
}

// loadRenumbered lets the graph assign ids, and returns them by the old id's key.
func loadRenumbered(g *gremlingo.GraphTraversalSource, vertices []*Vertex) (map[string]any, error) {
	assigned := make(map[string]any, len(vertices))
	for _, v := range vertices {
		r, err := addVertex(g.AddV(v.Label), v, false).Id().Next()
		if err != nil {
			return nil, fmt.Errorf("vertex %v: %w", v.ID, cleanError(err))
		}
		assigned[Encode(v.ID).Key()] = r.Data
	}
	return assigned, nil
}

// All reads the whole graph for export.
func (db *DB) All(ctx context.Context) ([]*Vertex, []*Edge, error) {
	type both struct {
		v []*Vertex
		e []*Edge
	}
	r, err := read(ctx, db, func(g *gremlingo.GraphTraversalSource) (both, error) {
		v, err := fetchVertices(g.V())
		if err != nil {
			return both{}, err
		}
		e, err := fetchEdges(g.E())
		return both{v, between(v, e)}, err
	})
	return r.v, r.e, err
}
