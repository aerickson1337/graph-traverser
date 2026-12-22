package graph

import (
	"testing"
	"time"
)

func TestQueryValidate(t *testing.T) {
	for _, q := range []Query{
		{Text: "x"},
		{Terms: []Term{{Key: "age", Op: OpMore, Value: "30"}, {Key: "born", Op: OpLess, Value: "2001-02-03"}, {Key: "name", Op: OpContains, Value: ""}}},
	} {
		if err := q.Validate(); err != nil {
			t.Errorf("%+v: %v", q, err)
		}
	}
	for _, q := range []Query{
		{},
		{Terms: []Term{{Key: "age", Op: OpMore, Value: "old"}}},
		{Terms: []Term{{Key: "age", Op: "~", Value: "1"}}},
		{Terms: []Term{{Key: "", Op: OpIs, Value: "1"}}},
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

func TestDateSpan(t *testing.T) {
	for text, want := range map[string][2]string{
		"1996":                     {"1996-01-01T00:00:00Z", "1997-01-01T00:00:00Z"},
		"1996-12":                  {"1996-12-01T00:00:00Z", "1997-01-01T00:00:00Z"},
		"1996-07-04":               {"1996-07-04T00:00:00Z", "1996-07-05T00:00:00Z"},
		"1996-07-04t09:30":         {"1996-07-04T09:30:00Z", "1996-07-04T09:31:00Z"},
		"1996-07-04T09:30:15.250Z": {"1996-07-04T09:30:15.25Z", "1996-07-04T09:30:15.251Z"},
	} {
		from, to, ok := DateSpan(text)
		if got := [2]string{from.Format(time.RFC3339Nano), to.Format(time.RFC3339Nano)}; !ok || got != want {
			t.Errorf("%s: %v, %v", text, got, ok)
		}
	}
	for _, text := range []string{"", "12", "1996-13", "07-04", "Chai", "1996-07-04 "} {
		if _, _, ok := DateSpan(text); ok {
			t.Errorf("%q is a date", text)
		}
	}
}

func TestExact(t *testing.T) {
	for text, want := range map[string]bool{"12": true, "-1.5": true, "2026-01-31T09:30:00Z": true, "2026-01-31": false, "Chai": false} {
		if _, ok := (Term{Value: text}).Exact(); ok != want {
			t.Errorf("%s: %v", text, ok)
		}
	}
}
