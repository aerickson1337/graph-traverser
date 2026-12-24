// Package sample makes up test data that fits a schema.
package sample

import (
	"cmp"
	"errors"
	"fmt"
	"maps"
	"math"
	"math/rand/v2"
	"slices"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// MaxElements is the most vertices, and the most edges, that Generate makes.
const MaxElements = 20000

// MarkKey is the property that Options.Mark sets.
const MarkKey = "testData"

// Options controls Generate. The same options always give the same data.
type Options struct {
	Vertices int // how many to make. Edges follow in proportion.
	Seed     uint64
	Mark     bool      // set testData = true on everything, so it can be found again
	Now      time.Time // dates are made up from the two years before it
}

type generator struct {
	Options
	rnd    *rand.Rand
	nextID int64
	byName map[string][]any // ids of the vertices of each label
}

// Generate makes up elements with the labels, properties, types and connections
// of a schema, in the proportions that its counts give. Their ids only serve to
// tell which vertices the edges connect.
func Generate(s *graph.Schema, opt Options) (*graph.Elements, error) {
	if opt.Vertices < len(s.Vertices) || opt.Vertices > MaxElements {
		return nil, fmt.Errorf("the number of vertices must be from %d, one for each label, to %d", len(s.Vertices), MaxElements)
	}
	//nolint:gosec // test data should be repeatable, not secret
	g := &generator{Options: opt, rnd: rand.New(rand.NewPCG(opt.Seed, 0)), byName: map[string][]any{}}
	out := &graph.Elements{}
	sizes := share(s.Vertices, opt.Vertices)
	for i, l := range s.Vertices {
		for n := range sizes[i] {
			v := &graph.Vertex{ID: g.id(), Label: l.Label, Props: g.props(l, n+1, true)}
			g.byName[l.Label] = append(g.byName[l.Label], v.ID)
			out.Vertices = append(out.Vertices, v)
		}
	}
	var err error
	out.Edges, err = g.edges(s)
	return out, err
}

func (g *generator) id() any {
	g.nextID++
	return g.nextID
}

// count reads a missing count as one.
func count(n int64) float64 { return float64(max(n, 1)) }

// share divides total over labels by their counts, with at least one for each.
func share(labels []*graph.LabelInfo, total int) []int {
	sum := 0.0
	for _, l := range labels {
		sum += count(l.Count)
	}
	out := make([]int, len(labels))
	left := total
	for i, l := range labels {
		out[i] = max(1, int(count(l.Count)/sum*float64(total)))
		left -= out[i]
	}
	// Rounding leaves some over, or takes too many. The largest label settles it.
	largest := 0
	for i := range out {
		if out[i] > out[largest] {
			largest = i
		}
	}
	out[largest] = max(1, out[largest]+left)
	return out
}

func (g *generator) edges(s *graph.Schema) ([]*graph.Edge, error) {
	population := 0.0
	for _, l := range s.Vertices {
		population += count(l.Count)
	}
	labels := map[string]*graph.LabelInfo{}
	for _, l := range s.Edges {
		labels[l.Label] = l
	}
	sizes, total := make([]int, len(s.Connections)), 0
	for i, c := range s.Connections {
		sizes[i] = max(1, int(math.Round(count(c.Count)*float64(g.Vertices)/population)))
		if total += sizes[i]; total > MaxElements {
			return nil, fmt.Errorf("that would make more than %d edges: ask for fewer vertices", MaxElements)
		}
	}
	out := make([]*graph.Edge, 0, total)
	for i, c := range s.Connections {
		l := labels[c.Edge]
		if l == nil {
			return nil, errors.New("the schema does not list the edge label " + c.Edge)
		}
		used := map[[2]int]bool{}
		for n := range sizes[i] {
			from, to := g.pair(c, used)
			out = append(out, &graph.Edge{ID: g.id(), Label: c.Edge, Out: from, In: to, Props: g.props(l, n+1, false)})
		}
	}
	return out, nil
}

// pair picks two vertices to connect. It avoids connecting a vertex to itself and
// doing the same pair twice, as long as that is not hard.
func (g *generator) pair(c graph.Connection, used map[[2]int]bool) (from, to any) {
	a, b := g.byName[c.From], g.byName[c.To]
	var p [2]int
	for range 20 {
		p = [2]int{g.rnd.IntN(len(a)), g.rnd.IntN(len(b))}
		if !used[p] && a[p[0]] != b[p[1]] {
			break
		}
	}
	used[p] = true
	return a[p[0]], b[p[1]]
}

func (g *generator) props(l *graph.LabelInfo, n int, multi bool) []graph.Prop {
	var out []graph.Prop
	for _, p := range l.Props {
		if l.Seen > 0 && p.On > 0 && g.rnd.IntN(l.Seen) >= p.On {
			continue // not every element has it
		}
		times := 1
		if multi && p.Multi {
			times += g.rnd.IntN(3)
		}
		out = append(out, g.prop(p, hint{l.Label, p.Key, n}, times)...)
	}
	if g.Mark {
		out = slices.DeleteFunc(out, func(p graph.Prop) bool { return p.Key == MarkKey })
		out = append(out, graph.Prop{Key: MarkKey, Value: true})
	}
	graph.SortProps(out)
	return out
}

// prop makes up to times different values for one key.
func (g *generator) prop(info *graph.PropInfo, h hint, times int) []graph.Prop {
	t := g.pick(info.Types)
	if t == "" {
		return nil
	}
	var out []graph.Prop
	for range times {
		v := g.value(t, h)
		if t == "string" && info.UUIDs > 0 && g.rnd.IntN(max(info.Types[t], 1)) < info.UUIDs {
			v = g.uuid().String()
		}
		if !slices.ContainsFunc(out, func(p graph.Prop) bool { return graph.Same(p.Value, v) }) {
			out = append(out, graph.Prop{Key: info.Key, Value: v})
		}
	}
	return out
}

// pick draws a type as often as it occurs, so a mix of types stays a mix. It
// passes over types that cannot be written.
func (g *generator) pick(types map[string]int) string {
	names := slices.SortedFunc(maps.Keys(types), cmp.Compare[string])
	names = slices.DeleteFunc(names, func(t string) bool { return t == "other" || t == "null" })
	sum := 0
	for _, t := range names {
		sum += max(types[t], 1)
	}
	if sum == 0 {
		return ""
	}
	at := g.rnd.IntN(sum)
	for _, t := range names {
		if at -= max(types[t], 1); at < 0 {
			return t
		}
	}
	return ""
}
