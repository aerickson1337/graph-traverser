package graph

import (
	"fmt"
	"strconv"
	"time"
)

// Query says what to search for. An element has to fit the text and every term.
type Query struct {
	// Text may be in the label, the id, or the name or value of any property.
	Text  string `json:"text"`
	Terms []Term `json:"terms"`
}

// Term is what one property, or "label" or "id", has to be like.
type Term struct {
	Key   string `json:"key"`
	Op    string `json:"op" ts:"':' | ':=' | ':>' | ':<'"` // one of the Op constants
	Value string `json:"value"`
}

// What a term asks of a value.
const (
	OpContains = ":"
	OpIs       = ":="
	OpMore     = ":>"
	OpLess     = ":<"
)

// Bound returns the number or date that OpMore and OpLess compare with.
func (t Term) Bound() (any, error) {
	if n, err := strconv.ParseInt(t.Value, 10, 64); err == nil {
		return n, nil
	}
	if f, err := strconv.ParseFloat(t.Value, 64); err == nil {
		return f, nil
	}
	for _, layout := range []string{time.RFC3339, "2006-01-02"} {
		if d, err := time.Parse(layout, t.Value); err == nil {
			return d, nil
		}
	}
	return nil, fmt.Errorf("%s%s%s: %q is not a number or a date", t.Key, t.Op, t.Value, t.Value)
}

// Validate reports what is wrong with the query, if anything.
func (q Query) Validate() error {
	if q.Text == "" && len(q.Terms) == 0 {
		return fmt.Errorf("nothing to search for")
	}
	for _, t := range q.Terms {
		switch t.Op {
		case OpContains, OpIs:
		case OpMore, OpLess:
			if _, err := t.Bound(); err != nil {
				return err
			}
		default:
			return fmt.Errorf("unknown comparison %q", t.Op)
		}
		if t.Key == "" {
			return fmt.Errorf("a term needs a name")
		}
	}
	return nil
}
