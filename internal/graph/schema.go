package graph

import (
	"cmp"
	"slices"

	"github.com/google/uuid"
)

// Schema describes what is in the graph. Counts are exact. Property details come
// from the elements looked at, which is all of them unless Sampled is set.
type Schema struct {
	Vertices    []*LabelInfo `json:"vertices"`
	Edges       []*LabelInfo `json:"edges"`
	Connections []Connection `json:"connections"`
	Sampled     bool         `json:"sampled"`
}

// LabelInfo is one vertex or edge label.
type LabelInfo struct {
	Label string      `json:"label"`
	Count int64       `json:"count"`
	Seen  int         `json:"seen"`
	Props []*PropInfo `json:"props"`
}

// PropInfo is one property key on a label. Types maps a type to the number of
// elements that use it: more than one type is often a bug in the writer.
type PropInfo struct {
	Key   string         `json:"key"`
	On    int            `json:"on"`
	Multi bool           `json:"multi"`
	Types map[string]int `json:"types"`
	// UUIDs is how many of those with type string hold a UUID as text, as graphs do that
	// have no type for it.
	UUIDs int `json:"uuids,omitempty"`
}

// Connection counts the edges of one label between two vertex labels.
type Connection struct {
	From  string `json:"from"`
	Edge  string `json:"edge"`
	To    string `json:"to"`
	Count int64  `json:"count"`
}

// Describe sums up a label that count elements have, from the properties of some of them.
func Describe(label string, count int64, seen [][]Prop) *LabelInfo {
	info := &LabelInfo{Label: label, Count: count, Seen: len(seen), Props: []*PropInfo{}}
	for _, props := range seen {
		info.add(props)
	}
	slices.SortFunc(info.Props, func(a, b *PropInfo) int { return cmp.Compare(a.Key, b.Key) })
	return info
}

// NewSchema puts labels and connections in order, most common first.
func NewSchema(vertices, edges []*LabelInfo, links []Connection) *Schema {
	byCount := func(a, b *LabelInfo) int {
		return cmp.Or(cmp.Compare(b.Count, a.Count), cmp.Compare(a.Label, b.Label))
	}
	slices.SortFunc(vertices, byCount)
	slices.SortFunc(edges, byCount)
	slices.SortFunc(links, func(a, b Connection) int {
		return cmp.Or(cmp.Compare(b.Count, a.Count), cmp.Compare(a.From, b.From), cmp.Compare(a.Edge, b.Edge), cmp.Compare(a.To, b.To))
	})
	out := &Schema{Vertices: vertices, Edges: edges, Connections: links}
	for _, l := range slices.Concat(vertices, edges) {
		out.Sampled = out.Sampled || l.Count > int64(l.Seen)
	}
	return out
}

// uuidText reports whether a value is a UUID written as text, in its usual form.
func uuidText(v any) bool {
	s, ok := v.(string)
	return ok && len(s) == 36 && uuid.Validate(s) == nil
}

// prop finds what is known about a key, or starts it.
func (l *LabelInfo) prop(key string) *PropInfo {
	for _, p := range l.Props {
		if p.Key == key {
			return p
		}
	}
	info := &PropInfo{Key: key, Types: map[string]int{}}
	l.Props = append(l.Props, info)
	return info
}

func (l *LabelInfo) add(props []Prop) {
	for key, list := range ByKey(props) {
		info := l.prop(key)
		info.On++
		info.Multi = info.Multi || len(list) > 1
		seen := map[string]bool{}
		for _, p := range list {
			if t := Encode(p.Value).T; !seen[t] {
				seen[t] = true
				info.Types[t]++
			}
		}
		if !slices.ContainsFunc(list, func(p Prop) bool { return !uuidText(p.Value) }) {
			info.UUIDs++
		}
	}
}
