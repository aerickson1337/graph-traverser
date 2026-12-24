package inspect

import (
	"fmt"
	"regexp"
	"slices"
	"strings"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

var (
	step    = regexp.MustCompile(`\b(hasLabel|has|hasNot|values|valueMap|properties|out|in|both|outE|inE|bothE)\(((?:[^()]|\([^()]*\))*)\)`)
	literal = regexp.MustCompile(`'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"`)
)

// Hints says which names in a query the graph does not have, and which numbers are
// compared with text. Such a query fails nowhere: it gives nothing, which reads as an answer.
func Hints(query string, s *graph.Schema) []string {
	in := namesIn(query, s)
	var out []string
	for _, m := range step.FindAllStringSubmatch(query, -1) {
		for _, h := range in.hints(m[1], m[2]) {
			if h != "" && !slices.Contains(out, h) {
				out = append(out, h)
			}
		}
	}
	return out
}

// Failed says what may be behind the error of a query: a property with more than one type,
// or something that is not a traversal.
func Failed(query string, err error, s *graph.Schema) []string {
	if regexp.MustCompile(`no viable alternative|token recognition|mismatched input|extraneous input|Failed to interpret`).MatchString(err.Error()) {
		return []string{"query takes a Gremlin traversal and nothing else: no closures, variables, imports or Groovy such as UUID.randomUUID()"}
	}
	if regexp.MustCompile(`No enum constant .*Order\.(decr|incr)`).MatchString(err.Error()) {
		return []string{"write desc for decr, and asc for incr"}
	}
	if s == nil {
		return nil
	}
	in := namesIn(query, s)
	var out []string
	for _, k := range literals(query) {
		if types := in.props[k]; len(types) > 1 && !slices.ContainsFunc(out, func(h string) bool { return strings.HasPrefix(h, k+" ") }) {
			out = append(out, fmt.Sprintf(`%s has more than one type: %s. "graph-traverser check" says where`, k, counted(types)))
		}
	}
	return out
}

// HintsFor is the same for a search that found nothing.
func HintsFor(q graph.Query, s *graph.Schema) []string {
	in := namesIn("", s)
	var out []string
	for _, t := range q.Terms {
		if hint := in.term(t); hint != "" {
			out = append(out, hint)
		}
	}
	return out
}

func (u *used) term(t graph.Term) string {
	types := u.props[t.Key]
	switch {
	case t.Key == "id":
		return ""
	case t.Key == "label":
		return unknown("the graph", "label", t.Value, u.labels)
	case types == nil:
		return u.property(t.Key)
	case types["date"] == 0 || t.Op != graph.OpMore && t.Op != graph.OpLess:
		return ""
	}
	if b, err := t.Bound(); err != nil || isTime(b) {
		return ""
	}
	return fmt.Sprintf("%s is a date. Compare it with a whole one, as in %s%s2026-01-31", t.Key, t.Key, t.Op)
}

func isTime(v any) bool { _, ok := v.(time.Time); return ok }

// Asked lists the texts that a query compares properties with, as has("name", "Ada").
func Asked(query string) []graph.Term {
	var out []graph.Term
	for _, m := range step.FindAllStringSubmatch(query, -1) {
		args := literals(m[2])
		if n := len(args); m[1] == "has" && n >= 2 && strings.Count(top(m[2]), ",") == n-1 && !strings.Contains(m[2], "(") {
			out = append(out, graph.Term{Key: args[n-2], Op: graph.OpContains, Value: args[n-1]})
		}
	}
	return out
}

// Near says that nothing has just the value that was asked for, and what comes close.
func Near(asked graph.Term, f *graph.Found) string {
	same := func(s string) string { return strings.ToLower(strings.Join(strings.Fields(s), " ")) }
	for _, x := range items(&f.Elements) {
		for _, p := range x.Props {
			s, ok := p.Value.(string)
			if !ok || p.Key != asked.Key || same(s) != same(asked.Value) {
				continue
			}
			if s == asked.Value {
				return ""
			}
			return fmt.Sprintf("no %s is exactly %q, but %s %s has %q", p.Key, asked.Value, x.Label, text(graph.Encode(x.ID)), s)
		}
	}
	return ""
}

// used are the names that a query may use, and the types of the properties.
type used struct {
	labels, edges []string
	props         map[string]map[string]int
	of            string // whose properties these are, if the query is about one label
}

func (u *used) hints(step, args string) (out []string) {
	if step == "has" {
		return u.has(args, literals(args))
	}
	for _, name := range literals(args) {
		switch step {
		case "hasLabel":
			out = append(out, unknown("the graph", "label", name, u.labels))
		case "out", "in", "both", "outE", "inE", "bothE":
			out = append(out, unknown("the graph", "edge label", name, u.edges))
		default:
			out = append(out, u.property(name))
		}
	}
	return out
}

func (u *used) property(name string) string {
	if u.of == "" {
		return unknown("the graph", "property", name, known(u.props))
	}
	s := unknown(u.of, "property", name, known(u.props))
	if s != "" && !strings.Contains(s, "Did you mean") {
		s += ". It has " + strings.Join(known(u.props), ", ")
	}
	return s
}

// has reads has(key), has(key, value) and has(label, key, value).
func (u *used) has(all string, args []string) []string {
	if len(args) == 0 || !strings.ContainsAny(strings.TrimSpace(all)[:1], `'"`) {
		return nil // such as has(T.id, …)
	}
	var out []string
	key, rest := args[0], args[1:]
	if strings.Count(top(all), ",") == 2 && len(rest) > 0 {
		out = append(out, unknown("the graph", "label", key, u.labels))
		key, rest = rest[0], rest[1:]
	}
	types := u.props[key]
	if types == nil {
		return append(out, u.property(key))
	}
	if len(rest) > 0 && types["string"] == 0 && onlyNumbers(types) {
		out = append(out, fmt.Sprintf("%s is a number (%s), and %q is text, which never equals or compares with one", key, counted(types), rest[0]))
	}
	return out
}

func onlyNumbers(types map[string]int) bool {
	for t := range types {
		if !numbers[t] {
			return false
		}
	}
	return true
}

// top is the text without what is in quotes or in brackets.
func top(s string) string {
	s = literal.ReplaceAllString(s, "")
	return regexp.MustCompile(`\([^()]*\)`).ReplaceAllString(s, "")
}

func literals(s string) []string {
	var out []string
	for _, m := range literal.FindAllStringSubmatch(s, -1) {
		out = append(out, m[1]+m[2])
	}
	return out
}

var ofLabel = regexp.MustCompile(`\bhasLabel\(\s*(?:'([^']*)'|"([^"]*)")\s*\)`)

// namesIn collects the names of the graph. A query that names one label and stays there,
// with no step along an edge, is about the properties of that label only.
func namesIn(query string, s *graph.Schema) *used {
	u := &used{props: map[string]map[string]int{}}
	only := ""
	if m := ofLabel.FindAllStringSubmatch(query, -1); len(m) == 1 && !moves.MatchString(query) {
		only = m[0][1] + m[0][2]
	}
	for _, l := range slices.Concat(s.Vertices, s.Edges) {
		u.labels = append(u.labels, l.Label)
		if l.Label == only {
			u.of = only
		}
	}
	for _, l := range s.Edges {
		u.edges = append(u.edges, l.Label)
	}
	for _, l := range slices.Concat(s.Vertices, s.Edges) {
		if u.of == "" || l.Label == u.of {
			u.add(l.Props)
		}
	}
	return u
}

var moves = regexp.MustCompile(`\b(out|in|both|outE|inE|bothE|outV|inV|bothV|otherV)\(`)

func (u *used) add(props []*graph.PropInfo) {
	for _, p := range props {
		if u.props[p.Key] == nil {
			u.props[p.Key] = map[string]int{}
		}
		for t, n := range p.Types {
			u.props[p.Key][t] += n
		}
	}
}

func known(props map[string]map[string]int) []string {
	out := make([]string, 0, len(props))
	for k := range props {
		out = append(out, k)
	}
	slices.Sort(out)
	return out
}

// unknown says that who has no such name, and which it may have meant.
func unknown(who, what, name string, have []string) string {
	if slices.Contains(have, name) {
		return ""
	}
	best, least := "", len(name)/3+2
	for _, h := range have {
		if d := distance(strings.ToLower(name), strings.ToLower(h)); d < least {
			best, least = h, d
		}
	}
	if best != "" {
		return fmt.Sprintf("%s has no %s %q. Did you mean %q?", who, what, name, best)
	}
	return fmt.Sprintf("%s has no %s %q", who, what, name)
}

// distance is how many letters to add, drop or change to get from one word to the other.
func distance(a, b string) int {
	x, y := []rune(a), []rune(b)
	row := make([]int, len(y)+1)
	for j := range row {
		row[j] = j
	}
	for i := range x {
		diagonal := row[0]
		row[0] = i + 1
		for j := range y {
			change := diagonal
			if x[i] != y[j] {
				change++
			}
			diagonal = row[j+1]
			row[j+1] = min(change, row[j]+1, row[j+1]+1)
		}
	}
	return row[len(y)]
}
