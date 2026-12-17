package graph

import (
	"sort"
	"strings"
)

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

// ByKey groups properties by their key.
func ByKey(props []Prop) map[string][]Prop {
	out := map[string][]Prop{}
	for _, p := range props {
		out[p.Key] = append(out[p.Key], p)
	}
	return out
}

func sameProps(a, b []Prop) bool {
	if len(a) != len(b) {
		return false
	}
	for i := range a {
		if !Same(a[i].Value, b[i].Value) {
			return false
		}
	}
	return true
}

// touched lists the keys an edit changes and, of those, the ones that moved
// under it. Keys the editor left alone are never written, so a save does not
// undo what the application wrote to them.
func (c *Change) touched(current []Prop) (keys, conflicts []string) {
	base, want, now := ByKey(c.Base), ByKey(c.Want), ByKey(current)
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

// Check returns the keys to write, or a Conflict. now is the element itself.
func (c *Change) Check(current []Prop, now any) ([]string, error) {
	keys, conflicts := c.touched(current)
	if len(conflicts) > 0 && !c.Force {
		return nil, &Conflict{conflicts, now}
	}
	return keys, nil
}

// Plan works out how to turn the values of one key into others, leaving the ones
// that stay the same alone, so they keep their ids and meta-properties.
func Plan(now, want []Prop) (drop, add []Prop) {
	if len(now) <= 1 && len(want) == 1 {
		return nil, want // writing a single value replaces the old one
	}
	old := make(map[string]Prop, len(now))
	for _, p := range now {
		old[Key(p.ID)] = p
	}
	for _, p := range want {
		id := Key(p.ID)
		if o, ok := old[id]; ok && Same(o.Value, p.Value) {
			delete(old, id)
			continue
		}
		add = append(add, p)
	}
	for _, p := range now {
		if _, ok := old[Key(p.ID)]; ok {
			drop = append(drop, p)
		}
	}
	return drop, add
}
