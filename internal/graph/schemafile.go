package graph

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"maps"
	"slices"
	"strings"
)

const (
	schemaFormat  = "graph-traverser/schema"
	schemaVersion = 1
)

type schemaFile struct {
	Format  string `json:"format"`
	Version int    `json:"version"`
	*Schema
}

// WriteSchema writes a schema as a file. It holds names, types and counts, and
// no values from the graph.
func WriteSchema(w io.Writer, s *Schema) error {
	enc := json.NewEncoder(w)
	enc.SetEscapeHTML(false)
	enc.SetIndent("", "  ")
	return enc.Encode(schemaFile{schemaFormat, schemaVersion, s})
}

// ReadSchema reads a schema file, which people may have written by hand: counts
// and how often a property is set can be left out.
func ReadSchema(r io.Reader) (*Schema, error) {
	dec := json.NewDecoder(r)
	dec.DisallowUnknownFields()
	file := schemaFile{Schema: &Schema{}}
	if err := dec.Decode(&file); err != nil {
		return nil, fmt.Errorf("not a schema file: %w", err)
	}
	if file.Format != schemaFormat {
		return nil, fmt.Errorf("not a schema file: \"format\" should be %q", schemaFormat)
	}
	if file.Version != schemaVersion {
		return nil, fmt.Errorf("the schema file has version %d, and only %d can be read", file.Version, schemaVersion)
	}
	return file.Schema, file.check()
}

func (s *Schema) check() error {
	if len(s.Vertices) == 0 {
		return errors.New("the schema has no vertex labels")
	}
	vertices, err := checkLabels("vertex", s.Vertices)
	if err != nil {
		return err
	}
	edges, err := checkLabels("edge", s.Edges)
	if err != nil {
		return err
	}
	for _, c := range s.Connections {
		if !vertices[c.From] || !vertices[c.To] || !edges[c.Edge] {
			return fmt.Errorf("the connection %s –%s→ %s uses a label that the schema does not list", c.From, c.Edge, c.To)
		}
		if c.Count < 0 {
			return fmt.Errorf("the connection %s –%s→ %s has a negative count", c.From, c.Edge, c.To)
		}
	}
	return nil
}

func checkLabels(kind string, list []*LabelInfo) (map[string]bool, error) {
	known := map[string]bool{}
	for _, l := range list {
		switch {
		case l == nil || l.Label == "":
			return nil, fmt.Errorf("a %s label has no name", kind)
		case known[l.Label]:
			return nil, fmt.Errorf("the %s label %s appears twice", kind, l.Label)
		case l.Count < 0:
			return nil, fmt.Errorf("the %s label %s has a negative count", kind, l.Label)
		}
		known[l.Label] = true
		if err := l.checkProps(); err != nil {
			return nil, err
		}
	}
	return known, nil
}

// checkTypes takes the names of types in capitals too, as in UUID and BigDecimal.
func (p *PropInfo) checkTypes() error {
	types := make(map[string]int, len(p.Types))
	for t, n := range p.Types {
		name := strings.ToLower(t)
		if !KnownType(name) {
			return fmt.Errorf("%q is not a type. The types are string, list, set, map, %s", t, strings.Join(slices.Sorted(maps.Keys(parsers)), ", "))
		}
		if n < 0 {
			return fmt.Errorf("the type %s has a negative count", t)
		}
		types[name] += n
	}
	p.Types = types
	if p.UUIDs < 0 || p.UUIDs > max(types["string"], 1) {
		return errors.New("uuids is how many of the string values are UUIDs, so it cannot be more than those")
	}
	return nil
}

func (l *LabelInfo) checkProps() error {
	for _, p := range l.Props {
		if p == nil || p.Key == "" {
			return fmt.Errorf("a property of %s has no name", l.Label)
		}
		if len(p.Types) == 0 {
			return fmt.Errorf("%s.%s has no type", l.Label, p.Key)
		}
		if err := p.checkTypes(); err != nil {
			return fmt.Errorf("%s.%s: %w", l.Label, p.Key, err)
		}
	}
	return nil
}
