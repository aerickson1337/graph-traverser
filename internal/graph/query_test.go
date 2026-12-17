package graph

import (
	"testing"
	"time"
)

func TestQueryValidate(t *testing.T) {
	for _, q := range []Query{
		{Text: "x"},
		{Terms: []Term{{"age", OpMore, "30"}, {"born", OpLess, "2001-02-03"}, {"name", OpContains, ""}}},
	} {
		if err := q.Validate(); err != nil {
			t.Errorf("%+v: %v", q, err)
		}
	}
	for _, q := range []Query{
		{},
		{Terms: []Term{{"age", OpMore, "old"}}},
		{Terms: []Term{{"age", "~", "1"}}},
		{Terms: []Term{{"", OpIs, "1"}}},
	} {
		if q.Validate() == nil {
			t.Errorf("%+v was accepted", q)
		}
	}
}

func TestBound(t *testing.T) {
	for text, want := range map[string]any{
		"9007199254740993":     int64(9007199254740993),
		"-1.5":                 -1.5,
		"2026-01-31":           time.Date(2026, 1, 31, 0, 0, 0, 0, time.UTC),
		"2026-01-31T09:30:00Z": time.Date(2026, 1, 31, 9, 30, 0, 0, time.UTC),
	} {
		if got, err := (Term{Value: text}).Bound(); err != nil || got != want {
			t.Errorf("%s: %v, %v", text, got, err)
		}
	}
}
