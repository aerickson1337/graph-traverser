package inspect

import (
	"fmt"
	"io"
	"maps"
	"regexp"
	"slices"
	"strings"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// Schema writes the labels, their properties with their types, and how they connect.
func Schema(w io.Writer, s *graph.Schema) {
	for _, part := range []struct {
		title  string
		labels []*graph.LabelInfo
	}{{"Vertices", s.Vertices}, {"Edges", s.Edges}} {
		_, _ = fmt.Fprintln(w, part.title)
		for _, l := range part.labels {
			_, _ = fmt.Fprintf(w, "  %s (%d)%s\n", l.Label, l.Count, propsText(l))
		}
	}
	_, _ = fmt.Fprintln(w, "Connections")
	for _, c := range s.Connections {
		_, _ = fmt.Fprintf(w, "  %s -%s-> %s (%d)\n", c.From, c.Edge, c.To, c.Count)
	}
	if s.Sampled {
		_, _ = fmt.Fprintln(w, "Counts of labels are exact. Properties come from the first elements of each label.")
	}
}

func propsText(l *graph.LabelInfo) string {
	if len(l.Props) == 0 {
		return ""
	}
	out := make([]string, len(l.Props))
	for i, p := range l.Props {
		out[i] = propText(p)
		if p.On < l.Seen {
			out[i] += fmt.Sprintf(" on %d of %d", p.On, l.Seen)
		}
	}
	return ": " + strings.Join(out, ", ")
}

func propText(p *graph.PropInfo) string {
	s := p.Key + " " + strings.Join(slices.Sorted(maps.Keys(p.Types)), "|")
	if len(p.Types) > 1 {
		s += " (mixed: " + counted(p.Types) + ")"
	}
	if p.UUIDs > 0 && p.UUIDs == p.Types["string"] {
		s += " (UUIDs)"
	}
	if p.Multi {
		s += "[]"
	}
	return s
}

const (
	few  = 3   // results that are printed in full
	wide = 160 // characters of a line, if there are more
)

// Elements writes what was found, one on each line, with only those properties if any are named.
func Elements(w io.Writer, f *graph.Found, only []string) {
	for _, x := range items(&f.Elements, f.Ends...) {
		x.What = "added"
		if len(only) > 0 {
			x.Props = slices.DeleteFunc(slices.Clone(x.Props), func(p graph.Prop) bool { return !slices.Contains(only, p.Key) })
		}
		line := []rune(strings.TrimPrefix(x.line(), "+ "))
		if n := len(f.Vertices) + len(f.Edges); len(only) == 0 && n > few && len(line) > wide {
			line = append(line[:wide], []rune(" … (-keys chooses, show has all)")...)
		}
		_, _ = fmt.Fprintln(w, string(line))
	}
}

// ElementsJSON is the same as plain JSON.
func ElementsJSON(g *graph.Elements) []any {
	out := []any{}
	for _, x := range items(g) {
		out = append(out, jsonOf(x.ID, x.Label, x.Ends, x.Props))
	}
	return out
}

const named = 12 // neighbors of one kind that are listed

// Vertex writes a vertex, and what it connects to by each kind of edge. g has it and its neighbors.
func Vertex(w io.Writer, g *graph.Snapshot, id any) {
	others := map[string]*graph.Vertex{}
	for _, v := range g.Vertices {
		others[graph.Key(v.ID)] = v
	}
	if v := others[graph.Key(id)]; v != nil {
		_, _ = fmt.Fprintf(w, "%s %s\n", v.Label, text(graph.Encode(v.ID)))
		for _, k := range keys(v.Props) {
			_, _ = fmt.Fprintf(w, "  %s: %s\n", k, valuesText(valuesOf(v.Props, k)))
		}
	}
	groups := connected(g.Edges, others, graph.Key(id))
	for _, k := range slices.Sorted(maps.Keys(groups)) {
		names, more := groups[k], ""
		if n := len(names); n > named {
			names, more = names[:named], fmt.Sprintf(", … %d more", n-named)
		}
		_, _ = fmt.Fprintf(w, "%s (%d): %s%s\n", k, len(groups[k]), strings.Join(names, ", "), more)
	}
	if g.Truncated {
		_, _ = fmt.Fprintln(w, "It has more neighbors than these.")
	}
}

// connected names the vertices at the other ends of a vertex's edges, by the kind of edge.
func connected(edges []*graph.Edge, others map[string]*graph.Vertex, at string) map[string][]string {
	groups := map[string][]string{}
	add := func(way string, end any) {
		if other, ok := others[graph.Key(end)]; ok {
			key := fmt.Sprintf(way, other.Label)
			groups[key] = append(groups[key], text(graph.Encode(other.ID))+nameOf(other))
		}
	}
	for _, e := range edges {
		if graph.Key(e.Out) == at {
			add("-"+e.Label+"-> %s", e.In)
		}
		if graph.Key(e.In) == at {
			add("<-"+e.Label+"- %s", e.Out)
		}
	}
	return groups
}

// nameOf is what people would call a vertex, if it has a property for that.
func nameOf(v *graph.Vertex) string {
	for _, k := range []string{"name", "title", "code", "key"} {
		if values := valuesOf(v.Props, k); len(values) > 0 {
			return " " + short(values[0])
		}
	}
	return ""
}

var term = regexp.MustCompile(`^([^\s:]+)(:=|:>|:<|:)(.+)$`)

// Terms reads what to find: words, key:value, key:=value, key:>value and key:<value, where
// the key may also be label or id. An element has to fit all of them.
func Terms(args []string) graph.Query {
	var q graph.Query
	for _, a := range args {
		m := term.FindStringSubmatch(a)
		if len(m) == 0 || strings.HasPrefix(m[3], "//") { // no key, or a URL
			q.Words = append(q.Words, a)
			continue
		}
		q.Terms = append(q.Terms, graph.Term{Key: m[1], Op: m[2], Value: m[3]})
	}
	return q
}

// Quoted is a hint for a search that found nothing, if conditions were quoted as one.
func Quoted(args []string) string {
	for _, a := range args {
		if parts := strings.Fields(a); len(parts) > 1 && slices.ContainsFunc(parts[1:], term.MatchString) {
			return fmt.Sprintf("%q was looked for as one text. Give each condition as an argument of its own", a)
		}
	}
	return ""
}
