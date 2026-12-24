package graph

import (
	"fmt"
	"strconv"
	"strings"
	"time"
)

// Query says what to search for. An element has to fit the text and every term.
type Query struct {
	// Text may be in the label, the id, or the name or value of any property.
	Text  string `json:"text"`
	Terms []Term `json:"terms"`
	// Words are more of such texts, all of which it has to fit.
	Words []string `json:"-"`
}

// Term is what one property, or "label" or "id", has to be like.
type Term struct {
	Key   string `json:"key"`
	Op    string `json:"op" ts:"':' | ':=' | ':>' | ':<'"` // one of the Op constants
	Value string `json:"value"`
	// AnyCase takes every property whose name is Key but for upper and lower case,
	// for a name that the browser has not seen.
	AnyCase bool `json:"anyCase,omitempty"`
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
	for _, layout := range []string{time.RFC3339, time.DateOnly} {
		if d, err := time.Parse(layout, strings.ToUpper(t.Value)); err == nil {
			return d, nil
		}
	}
	return nil, fmt.Errorf("%s%s%s: %q is not a number or a date", t.Key, t.Op, t.Value, t.Value)
}

// Exact returns the number or the moment that OpIs asks for, if the value is one. A
// date alone is not: the viewer writes dates with their time.
func (t Term) Exact() (any, bool) {
	bound, err := t.Bound()
	if _, date := bound.(time.Time); date {
		return bound, len(t.Value) > len(time.DateOnly)
	}
	return bound, err == nil
}

// DateSpan returns the time that the start of a date stands for, as the viewer writes
// dates: all of July for 1996-07. It ends before to.
func DateSpan(text string) (from, to time.Time, ok bool) {
	text = strings.ToUpper(text)
	for _, s := range []struct {
		layout              string
		years, months, days int
		rest                time.Duration
	}{
		{"2006", 1, 0, 0, 0},
		{"2006-01", 0, 1, 0, 0},
		{time.DateOnly, 0, 0, 1, 0},
		{"2006-01-02T15", 0, 0, 0, time.Hour},
		{"2006-01-02T15:04", 0, 0, 0, time.Minute},
		{"2006-01-02T15:04:05", 0, 0, 0, time.Second},
		{"2006-01-02T15:04:05.000Z", 0, 0, 0, time.Millisecond},
	} {
		if len(s.layout) != len(text) {
			continue // Parse takes more than the layout says, such as fractions of a second
		}
		if start, err := time.Parse(s.layout, text); err == nil {
			return start, start.AddDate(s.years, s.months, s.days).Add(s.rest), true
		}
	}
	return from, to, false
}

// Validate reports what is wrong with the query, if anything.
func (q Query) Validate() error {
	if q.Text == "" && len(q.Terms) == 0 && len(q.Words) == 0 {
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
