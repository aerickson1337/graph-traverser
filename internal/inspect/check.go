package inspect

import (
	"fmt"
	"io"
	"maps"
	"slices"
	"strings"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// Finding is something in a graph that is often a mistake, and where it is.
type Finding struct {
	What string `json:"what"`
	On   []any  `json:"on"` // ids, as plain JSON
}

// Check looks for what programs often write by mistake: a property with more than one
// type, text with a space at its end, edges that run against the others of their label,
// names that differ only in how they are written, and a property that hardly any lacks.
func Check(g *graph.Elements) []Finding {
	all := items(g)
	return slices.Concat(mixedTypes(all), spaces(all), backward(all), alike(all), lacking(all))
}

// spots groups the ids of elements by what is found on them.
type spots map[string][]any

func (s spots) add(what string, x item) { s[what] = append(s[what], Plain(graph.Encode(x.ID))) }

func (s spots) list(say func(what string) string) []Finding {
	var out []Finding
	for _, k := range slices.Sorted(maps.Keys(s)) {
		out = append(out, Finding{say(k), s[k]})
	}
	return out
}

func mixedTypes(all []item) []Finding {
	types := map[string]map[string]int{}
	most := map[string]string{}
	for l, props := range shapeOf(all).types {
		_, label, _ := strings.Cut(l, " ")
		for k, had := range props {
			types[label+"."+k] = had
			most[label+"."+k], _, _ = strings.Cut(counted(had), " ")
		}
	}
	found := spots{}
	for _, x := range all {
		for _, p := range x.Props {
			k := x.Label + "." + p.Key
			if t := graph.Encode(p.Value).T; t != most[k] {
				found.add(k+" "+t, x)
			}
		}
	}
	return found.list(func(what string) string {
		k, t := what[:strings.LastIndex(what, " ")], what[strings.LastIndex(what, " ")+1:]
		return fmt.Sprintf("%s has more than one type (%s). It is %s on", k, counted(types[k]), t)
	})
}

func spaces(all []item) []Finding {
	found := spots{}
	for _, x := range all {
		for _, p := range x.Props {
			if s, ok := p.Value.(string); ok && s != strings.TrimSpace(s) {
				found.add(x.Label+"."+p.Key, x)
			}
		}
	}
	return found.list(func(what string) string { return what + " starts or ends with a space on" })
}

// backward finds edges that go from A to B where more of that label go from B to A.
func backward(all []item) []Finding {
	links := shapeOf(all).links
	found := spots{}
	for _, x := range all {
		if there, back := links[x.link()], links[x.link().reverse()]; x.Edge && x.OutOf != x.Into && back > there {
			found.add(fmt.Sprintf("%d %s go from %s to %s, but the other way on", back, x.Label, x.Into, x.OutOf), x)
		}
	}
	return found.list(func(what string) string { return what })
}

// alike finds names that are the same but for upper and lower case, _ and -.
func alike(all []item) []Finding {
	names := map[string]map[string][]any{} // by where they are used and what they boil down to
	note := func(where, name string, x item) {
		k := where + "\n" + plainName(name)
		if names[k] == nil {
			names[k] = map[string][]any{}
		}
		names[k][name] = append(names[k][name], Plain(graph.Encode(x.ID)))
	}
	for _, x := range all {
		note(kind(x.Edge)+" label", x.Label, x)
		for _, k := range keys(x.Props) {
			note("property of "+x.Label, k, x)
		}
	}
	var out []Finding
	for _, k := range slices.Sorted(maps.Keys(names)) {
		forms := names[k]
		if len(forms) < 2 {
			continue
		}
		where, _, _ := strings.Cut(k, "\n")
		by := slices.SortedFunc(maps.Keys(forms), func(a, b string) int { return len(forms[b]) - len(forms[a]) })
		for _, rare := range by[1:] {
			out = append(out, Finding{fmt.Sprintf("%s %q (%d times) is written %q on", where, by[0], len(forms[by[0]]), rare), forms[rare]})
		}
	}
	return out
}

// lacking finds elements without a property that all but one in a hundred of their label have.
func lacking(all []item) []Finding {
	s := shapeOf(all)
	found := spots{}
	for _, x := range all {
		l := x.labelKey()
		for k, n := range s.keys[l] {
			if less := s.labels[l] - n; less > 0 && less*100 <= s.labels[l] && len(valuesOf(x.Props, k)) == 0 {
				found.add(fmt.Sprintf("%d of %d %s have %s. It is missing on", n, s.labels[l], x.Label, k), x)
			}
		}
	}
	return found.list(func(what string) string { return what })
}

// Findings writes what Check found, with up to limit ids of each.
func Findings(w io.Writer, list []Finding, limit int) {
	if len(list) == 0 {
		_, _ = fmt.Fprintln(w, "Nothing stands out: no mixed types, no spaces at the ends of text, no edges against the others, no names that differ only in how they are written, and no property that only a few lack.")
	}
	for _, f := range list {
		ids := make([]string, 0, limit)
		for _, id := range f.On[:min(limit, len(f.On))] {
			ids = append(ids, fmt.Sprintf("%s", id))
		}
		more := ""
		if n := len(f.On) - limit; n > 0 {
			more = fmt.Sprintf(", … %d more", n)
		}
		_, _ = fmt.Fprintf(w, "! %s %s%s\n", f.What, strings.Join(ids, ", "), more)
	}
}
