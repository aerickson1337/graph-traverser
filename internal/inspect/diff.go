package inspect

import (
	"cmp"
	"encoding/json"
	"fmt"
	"io"
	"reflect"
	"slices"
	"strings"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// Change is what became of one element.
type Change struct {
	What  string // added, changed or removed
	Edge  bool
	ID    any
	Label string
	Ends  []any  // out and in, of an edge
	OutOf string // the labels of those, if known
	Into  string
	Props []graph.Prop
	Was   []graph.Prop // of one that changed
	From  string       // the label before, if that changed
	Edges int          // that went with a removed vertex
}

// Diff is what became of a graph.
type Diff struct {
	Changes []Change
	Notes   []string // what looks wrong about it
}

type item struct {
	Change
	key string
}

// items lists the vertices of g, then its edges. ends are vertices that only name the ends of those.
func items(g *graph.Elements, ends ...*graph.Vertex) []item {
	out := make([]item, 0, len(g.Vertices)+len(g.Edges))
	labels := make(map[string]string, len(g.Vertices))
	for _, v := range ends {
		labels[graph.Key(v.ID)] = v.Label
	}
	for _, v := range g.Vertices {
		labels[graph.Key(v.ID)] = v.Label
		out = append(out, item{Change{ID: v.ID, Label: v.Label, Props: v.Props}, "v" + graph.Key(v.ID)})
	}
	for _, e := range g.Edges {
		out = append(out, item{Change{Edge: true, ID: e.ID, Label: e.Label, Ends: []any{e.Out, e.In}, OutOf: labels[graph.Key(e.Out)], Into: labels[graph.Key(e.In)], Props: e.Props}, "e" + graph.Key(e.ID)})
	}
	return out
}

func byKey(list []item) map[string]item {
	out := make(map[string]item, len(list))
	for _, x := range list {
		out[x.key] = x
	}
	return out
}

// Compare lists what was added, changed and removed from one state of a graph to another.
func Compare(before, after *graph.Elements) *Diff {
	old, now := items(before), items(after)
	was, is := byKey(old), byKey(now)
	d := &Diff{}
	for _, x := range now {
		b, ok := was[x.key]
		switch {
		case !ok:
			x.What = "added"
		case b.Label != x.Label || !sameProps(b.Props, x.Props) || !sameEnds(b.Ends, x.Ends):
			x.What, x.Was = "changed", b.Props
			if b.Label != x.Label {
				x.From = b.Label
			}
		default:
			continue
		}
		d.Changes = append(d.Changes, x.Change)
	}
	d.Changes = append(d.Changes, removed(old, is)...)
	d.Notes = notes(old, d.Changes)
	return d
}

// removed lists what is gone. An edge that went with its vertex is only counted there.
func removed(old []item, is map[string]item) []Change {
	var out []Change
	gone := map[string]int{}
	for _, x := range old {
		if _, ok := is[x.key]; ok {
			continue
		}
		x.What = "removed"
		if x.Edge {
			with := false
			for _, end := range x.Ends {
				if i, ok := gone["v"+graph.Key(end)]; ok {
					out[i].Edges++
					with = true
				}
			}
			if with {
				continue
			}
		}
		gone[x.key] = len(out) // vertices come first
		out = append(out, x.Change)
	}
	return out
}

func sameEnds(a, b []any) bool {
	return slices.EqualFunc(a, b, func(x, y any) bool { return graph.Key(x) == graph.Key(y) })
}

func sameProps(a, b []graph.Prop) bool {
	return len(a) == len(b) && len(changedKeys(a, b)) == 0
}

func changedKeys(a, b []graph.Prop) []string {
	var out []string
	for _, k := range keys(slices.Concat(a, b)) {
		if !reflect.DeepEqual(valuesOf(a, k), valuesOf(b, k)) {
			out = append(out, k)
		}
	}
	return out
}

// notes says what is new about the shape of the graph: a type that a property did not
// have, or a name that is not used anywhere yet. Those are often mistakes.
func notes(old []item, changes []Change) []string {
	if len(old) == 0 {
		return nil // everything is new
	}
	before := shapeOf(old)
	found := map[string]int{}
	var out []string
	for _, c := range changes {
		if c.What == "removed" {
			continue
		}
		for _, s := range before.news(&c) {
			if found[s]++; found[s] == 1 {
				out = append(out, s)
			}
		}
	}
	for i, s := range out {
		if n := found[s]; n > 1 {
			out[i] = fmt.Sprintf("%s (%d times)", s, n)
		}
	}
	return out
}

// shape is which labels a graph has, how they connect, and by label and key how many
// elements have a property, and with values of which type.
type shape struct {
	labels map[string]int
	keys   map[string]map[string]int            // by label: how many have each property
	types  map[string]map[string]map[string]int // by label and property
	links  map[link]int
}

// link is which labels an edge connects.
type link struct{ from, edge, to string }

func (l link) reverse() link { return link{l.to, l.edge, l.from} }

func (c *Change) link() link { return link{c.OutOf, c.Label, c.Into} }

func (c *Change) labelKey() string { return kind(c.Edge) + " " + c.Label }

func shapeOf(all []item) shape {
	s := shape{map[string]int{}, map[string]map[string]int{}, map[string]map[string]map[string]int{}, map[link]int{}}
	for _, x := range all {
		l := x.labelKey()
		if s.labels[l]++; s.labels[l] == 1 {
			s.keys[l], s.types[l] = map[string]int{}, map[string]map[string]int{}
		}
		if x.Edge {
			s.links[x.link()]++
		}
		for _, k := range keys(x.Props) {
			if s.keys[l][k]++; s.keys[l][k] == 1 {
				s.types[l][k] = map[string]int{}
			}
			for _, v := range valuesOf(x.Props, k) {
				s.types[l][k][v.T]++
			}
		}
	}
	return s
}

// rare is what goes against at least this many times as much: a few mistakes from before
// do not make the next one right.
const rare = 10

// news is what a changed element has that the graph did not, or hardly ever.
func (s shape) news(c *Change) []string {
	if s.labels[c.labelKey()] == 0 {
		return []string{fmt.Sprintf("%s label %q was not in the graph before", kind(c.Edge), c.Label)}
	}
	var out []string
	if c.Edge && c.What == "added" {
		out = append(out, s.newLink(c.link()))
	}
	for _, k := range keys(c.Props) {
		out = append(out, s.newProperty(c, k))
	}
	if c.What == "added" {
		out = append(out, s.missing(c))
	}
	return slices.DeleteFunc(out, func(s string) bool { return s == "" })
}

func (s shape) newLink(l link) string {
	n, back := s.links[l], s.links[l.reverse()]
	switch {
	case l.from != l.to && back > rare*n:
		return fmt.Sprintf("%s goes from %s to %s, the wrong way round? %d went from %s to %s before", l.edge, l.from, l.to, back, l.to, l.from)
	case n == 0:
		return fmt.Sprintf("%s goes from %s to %s, which none did before", l.edge, l.from, l.to)
	}
	return ""
}

func (s shape) newProperty(c *Change, k string) string {
	l := c.labelKey()
	for other, n := range s.keys[l] {
		if other != k && plainName(other) == plainName(k) && n > rare*s.keys[l][k] {
			return fmt.Sprintf("%s.%s is called %s on %d others", c.Label, k, other, n)
		}
	}
	had := s.types[l][k]
	if had == nil {
		return fmt.Sprintf("%s.%s is a property that no %s had before", c.Label, k, c.Label)
	}
	most := 0
	for _, n := range had {
		most = max(most, n)
	}
	for _, v := range valuesOf(c.Props, k) {
		if had[v.T] == 0 || most > rare*had[v.T] {
			return fmt.Sprintf("%s.%s is written as %s, but it was %s before", c.Label, k, v.T, counted(had))
		}
	}
	return ""
}

// missing names the properties that all others have, if there are enough to tell.
func (s shape) missing(c *Change) string {
	l := c.labelKey()
	var out []string
	for k, n := range s.keys[l] {
		if n >= rare && n == s.labels[l] && len(valuesOf(c.Props, k)) == 0 {
			out = append(out, k)
		}
	}
	if len(out) == 0 {
		return ""
	}
	slices.Sort(out)
	return fmt.Sprintf("%s is added without %s, which all %d had before", c.Label, strings.Join(out, ", "), s.labels[l])
}

// plainName is what a name boils down to, however it is written.
func plainName(s string) string {
	return strings.NewReplacer("_", "", "-", "", " ", "").Replace(strings.ToLower(s))
}

func counted(types map[string]int) string {
	names := make([]string, 0, len(types))
	for t := range types {
		names = append(names, t)
	}
	slices.SortFunc(names, func(a, b string) int { return cmp.Or(types[b]-types[a], cmp.Compare(a, b)) })
	for i, t := range names {
		names[i] = fmt.Sprintf("%s on %d", t, types[t])
	}
	return strings.Join(names, ", ")
}

func kind(edge bool) string {
	if edge {
		return "edge"
	}
	return "vertex"
}

// Text writes the changes, up to limit of them, after a line with how many there are.
func (d *Diff) Text(w io.Writer, limit int) {
	if len(d.Changes) == 0 {
		_, _ = fmt.Fprintln(w, "The graph is as it was.")
		return
	}
	_, _ = fmt.Fprintln(w, d.sum())
	for i, c := range d.Changes {
		if i == limit {
			_, _ = fmt.Fprintf(w, "… and %d more (-max %d shows all)\n", len(d.Changes)-limit, len(d.Changes))
			break
		}
		_, _ = fmt.Fprintln(w, c.line())
	}
	for _, n := range d.Notes {
		_, _ = fmt.Fprintln(w, "! "+n)
	}
}

// sum is such as "3 added (2 order, 1 placed), 1 removed (1 shipper) with 249 edges".
func (d *Diff) sum() string {
	var out []string
	for _, what := range []string{"added", "changed", "removed"} {
		labels, n, with := map[string]int{}, 0, 0
		for _, c := range d.Changes {
			if c.What == what {
				labels[c.Label]++
				n++
				with += c.Edges
			}
		}
		if n == 0 {
			continue
		}
		names := make([]string, 0, len(labels))
		for l := range labels {
			names = append(names, l)
		}
		slices.Sort(names)
		for i, l := range names {
			names[i] = fmt.Sprintf("%d %s", labels[l], l)
		}
		said := fmt.Sprintf("%d %s (%s)", n, what, strings.Join(names, ", "))
		if with > 0 {
			said += fmt.Sprintf(" with %d of the edges", with)
		}
		out = append(out, said)
	}
	return strings.Join(out, ", ")
}

func (c *Change) line() string {
	name := c.Label + " " + text(graph.Encode(c.ID))
	if c.Edge {
		name += "  " + strings.TrimSpace(c.OutOf+" "+text(graph.Encode(c.Ends[0]))) + " → " + strings.TrimSpace(c.Into+" "+text(graph.Encode(c.Ends[1])))
	}
	switch c.What {
	case "added":
		return strings.TrimRight("+ "+name+"  "+properties(c.Props), " ")
	case "removed":
		if c.Edges > 0 {
			name += fmt.Sprintf(" with %d of its edges", c.Edges)
		}
		return strings.TrimRight("- "+name+"  "+properties(c.Props), " ")
	}
	var parts []string
	if c.From != "" {
		parts = append(parts, "label: "+c.From+" → "+c.Label)
	}
	for _, k := range changedKeys(c.Was, c.Props) {
		parts = append(parts, k+": "+became(valuesOf(c.Was, k), valuesOf(c.Props, k)))
	}
	return "~ " + name + "  " + strings.Join(parts, ", ")
}

func became(was, is []graph.Value) string {
	switch {
	case len(was) == 0:
		return "(none) → " + valuesText(is)
	case len(is) == 0:
		return valuesText(was) + " → (none)"
	}
	s := valuesText(was) + " → " + valuesText(is)
	if a, b := typesOf(was), typesOf(is); a != b {
		s += " (" + a + " → " + b + ")"
	}
	return s
}

func typesOf(values []graph.Value) string {
	var out []string
	for _, v := range values {
		if !slices.Contains(out, v.T) {
			out = append(out, v.T)
		}
	}
	slices.Sort(out)
	return strings.Join(out, "|")
}

// MarshalJSON writes the changes as three lists of plain elements.
func (d *Diff) MarshalJSON() ([]byte, error) {
	out := map[string]any{"added": []any{}, "changed": []any{}, "removed": []any{}, "notes": append([]string{}, d.Notes...)}
	for _, c := range d.Changes {
		el := jsonOf(c.ID, c.Label, c.Ends, c.Props)
		el["kind"] = kind(c.Edge)
		if c.What == "changed" {
			el["was"] = jsonOf(c.ID, c.Label, nil, c.Was)["properties"]
			if c.From != "" {
				el["labelWas"] = c.From
			}
		}
		list, _ := out[c.What].([]any)
		out[c.What] = append(list, el)
	}
	return json.Marshal(out)
}

// Save writes a state of a graph, for a Compare later.
func Save(w io.Writer, g *graph.Elements) error { return json.NewEncoder(w).Encode(g) }

// Read reads what Save wrote.
func Read(r io.Reader) (*graph.Elements, error) {
	type saved struct {
		ID    json.RawMessage `json:"id"`
		Label string          `json:"label"`
		Out   json.RawMessage `json:"out"`
		In    json.RawMessage `json:"in"`
		Props []graph.Prop    `json:"props"`
	}
	var in struct {
		Vertices []saved `json:"vertices"`
		Edges    []saved `json:"edges"`
	}
	if err := json.NewDecoder(r).Decode(&in); err != nil {
		return nil, err
	}
	out := &graph.Elements{}
	for _, v := range in.Vertices {
		id, err := graph.Decode(v.ID)
		if err != nil {
			return nil, err
		}
		out.Vertices = append(out.Vertices, &graph.Vertex{ID: id, Label: v.Label, Props: v.Props})
	}
	for _, e := range in.Edges {
		var ids [3]any
		for i, raw := range []json.RawMessage{e.ID, e.Out, e.In} {
			var err error
			if ids[i], err = graph.Decode(raw); err != nil {
				return nil, err
			}
		}
		out.Edges = append(out.Edges, &graph.Edge{ID: ids[0], Label: e.Label, Out: ids[1], In: ids[2], Props: e.Props})
	}
	return out, nil
}
