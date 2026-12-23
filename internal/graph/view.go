package graph

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"slices"
	"strconv"
	"strings"
	"time"
)

// View is a named part of the graph: what it starts from, and what comes along with
// each of those. Or it is the whole graph, as far as the limit allows.
type View struct {
	Name   string   `json:"name"`
	About  string   `json:"about,omitempty"`  // in a sentence, for those who pick one
	Whole  bool     `json:"whole,omitempty"`  // the whole graph, and then nothing below is set
	Start  Texts    `json:"start,omitempty"`  // traversals of vertices or of edges, such as g.V().hasLabel('order')
	Time   string   `json:"time,omitempty"`   // the property that says when, on whatever it starts from
	Ranges []string `json:"ranges,omitempty"` // how far back one can look, such as 7d. The first is on at first
	Edges  string   `json:"edges,omitempty"`  // to walk from each start, or each end of a starting edge, to what comes along: both()
}

// Texts is a list that may be written as one text.
type Texts []string

// UnmarshalJSON takes a text, or a list of them.
func (t *Texts) UnmarshalJSON(b []byte) error {
	var one string
	if json.Unmarshal(b, &one) == nil {
		*t = Texts{one}
		return nil
	}
	return json.Unmarshal(b, (*[]string)(t))
}

// WholeGraph is what there is to open if the operator names no views.
func WholeGraph() []View { return []View{{Name: "Whole graph", Whole: true}} }

// ParseViews reads the views of a file: a JSON list, which is all there is to choose
// from. The first one is what a page opens with.
func ParseViews(b []byte) ([]View, error) {
	var out []View
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&out); err != nil {
		return nil, err
	}
	if _, err := dec.Token(); !errors.Is(err, io.EOF) {
		return nil, errors.New("there is more after the list of views")
	}
	if len(out) == 0 {
		return nil, errors.New("the list has no views")
	}
	return out, CheckViews(out)
}

// CheckViews says what is wrong with any of them, or with two that share a name.
func CheckViews(views []View) error {
	names := map[string]bool{}
	for _, v := range views {
		if err := v.Check(); err != nil {
			return fmt.Errorf("view %q: %w", v.Name, err)
		}
		if names[v.Name] {
			return fmt.Errorf("two views are called %q", v.Name)
		}
		names[v.Name] = true
	}
	return nil
}

// Check says what is wrong with the view, as far as its text tells.
func (v *View) Check() error {
	if v.Name == "" || v.Name == "*" {
		return errors.New("a view needs a name")
	}
	if v.Whole {
		if len(v.Start) > 0 || v.Time != "" || len(v.Ranges) > 0 || v.Edges != "" {
			return errors.New("whole is the whole graph, so it goes without start, time, ranges and edges")
		}
		return nil
	}
	return errors.Join(v.checkStart(), v.checkTime())
}

func (v *View) checkStart() error {
	if len(v.Start) == 0 {
		return errors.New(`start is missing: the traversals that it starts from, or "whole": true for the whole graph`)
	}
	for _, s := range v.Start {
		if !strings.HasPrefix(s, "g.") {
			return fmt.Errorf("start must be a traversal such as g.V().hasLabel('order'), not %q", s)
		}
	}
	return nil
}

func (v *View) checkTime() error {
	if (v.Time == "") != (len(v.Ranges) == 0) {
		return errors.New("time and ranges go together: a property that says when, and how far back to look")
	}
	for _, r := range v.Ranges {
		if _, err := ParseRange(r); err != nil {
			return err
		}
	}
	return nil
}

// Range returns how far back a range of this view goes, which "" means the first
// of, or 0 if the view has none.
func (v *View) Range(name string) (string, time.Duration, error) {
	if name == "" && len(v.Ranges) > 0 {
		name = v.Ranges[0]
	}
	if name == "" {
		return "", 0, nil
	}
	if !slices.Contains(v.Ranges, name) {
		return "", 0, fmt.Errorf("the view %q has no range %q", v.Name, name)
	}
	d, err := ParseRange(name)
	return name, d, err
}

// ParseRange reads a length of time such as 12h, 7d or 1y.
func ParseRange(s string) (time.Duration, error) {
	const day = 24 * time.Hour
	units := map[string]time.Duration{"m": time.Minute, "h": time.Hour, "d": day, "w": 7 * day, "y": 365 * day}
	if len(s) > 1 {
		unit, ok := units[s[len(s)-1:]]
		n, err := strconv.Atoi(s[:len(s)-1])
		if ok && err == nil && n > 0 && n <= int(100*365*day/unit) {
			return time.Duration(n) * unit, nil
		}
	}
	return 0, fmt.Errorf("%q is not a range such as 30m, 12h, 7d, 4w or 1y", s)
}

// Origin is one thing that a view starts from, and the vertices that came with it.
type Origin struct {
	At       time.Time // when it was, for a view with a time
	Vertices []string  // keys of the vertices to show for it, itself or its ends included
	Edge     string    // its key if it is an edge
}

// Reading is what a view gave, with what each part of it came from. So a shorter
// time can be cut from it, just as if only that had been read.
type Reading struct {
	Origins []Origin  // the newest first, for a view with a time
	Since   time.Time // how far back it was read
	Left    time.Time // when the newest was that did not fit, if All is truncated
	All     *Snapshot // what all origins together brought
}

// Cut returns what the view gives from a time on.
func (r *Reading) Cut(since time.Time) *Snapshot {
	if !since.After(r.Since) {
		return r.All
	}
	keep, recent := map[string]bool{}, map[string]bool{}
	n := 0
	for ; n < len(r.Origins) && !r.Origins[n].At.Before(since); n++ {
		for _, key := range r.Origins[n].Vertices {
			keep[key] = true
		}
		recent[r.Origins[n].Edge] = true
	}
	out := &Snapshot{EdgesCut: r.All.EdgesCut, Elements: Elements{Vertices: []*Vertex{}, Edges: []*Edge{}}}
	if !r.Left.Before(since) { // what did not fit is missing here too
		out.Truncated, out.Since = r.All.Truncated, r.All.Since
	}
	for _, v := range r.All.Vertices {
		if keep[Key(v.ID)] {
			out.Vertices = append(out.Vertices, v)
		}
	}
	out.Edges = Recent(r.Origins, recent, Between(out.Vertices, r.All.Edges))
	return out
}

// Recent leaves out edges that a view would start from, were they not too old. It
// tells them by their label: one that a recent edge has too.
func Recent(origins []Origin, recent map[string]bool, edges []*Edge) []*Edge {
	starts := slices.ContainsFunc(origins, func(o Origin) bool { return o.Edge != "" })
	if !starts {
		return edges
	}
	labels := map[string]bool{}
	for _, e := range edges {
		if recent[Key(e.ID)] {
			labels[e.Label] = true
		}
	}
	return slices.DeleteFunc(slices.Clone(edges), func(e *Edge) bool { return labels[e.Label] && !recent[Key(e.ID)] })
}
