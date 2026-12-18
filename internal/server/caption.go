package server

import (
	"fmt"
	"strings"
)

// Caption is what the UI writes under each vertex, by default: the value of the
// first of Keys that it has, or for the labels in ByLabel that key, and else its
// label. Without any, every vertex shows its label.
type Caption struct {
	Keys    []string          `json:"keys"`
	ByLabel map[string]string `json:"byLabel"`
}

// ParseCaption reads a list such as "name,code" or "airport=code,name": property
// keys to try in order, and label=key for one label. A key may be (id) or (label).
func ParseCaption(s string) (Caption, error) {
	c := Caption{Keys: []string{}, ByLabel: map[string]string{}}
	for part := range strings.SplitSeq(s, ",") {
		part = strings.TrimSpace(part)
		if part == "" {
			continue
		}
		label, key, isLabel := strings.Cut(part, "=")
		label, key = strings.TrimSpace(label), strings.TrimSpace(key)
		switch {
		case !isLabel:
			c.Keys = append(c.Keys, part)
		case label == "" || key == "":
			return Caption{}, fmt.Errorf("%q: give label=key", part)
		default:
			c.ByLabel[label] = key
		}
	}
	return c, nil
}
