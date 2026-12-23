package graph

import (
	"strings"
	"testing"
	"time"
)

func TestParseViews(t *testing.T) {
	views, err := ParseViews([]byte(`[
		{"name": "Recent", "start": "g.V().hasLabel('order')", "time": "at", "ranges": ["1d", "2w"], "edges": "both()"},
		{"name": "Fixed", "start": ["g.V()", "g.E()"]}, {"name": "All", "whole": true}]`))
	if err != nil || len(views) != 3 || !views[2].Whole || len(views[0].Start) != 1 || len(views[1].Start) != 2 {
		t.Fatalf("%v, %v", views, err)
	}
	for _, c := range []struct {
		view int
		name string
		want string
		back time.Duration
		ok   bool
	}{{0, "", "1d", 24 * time.Hour, true}, {0, "2w", "2w", 14 * 24 * time.Hour, true}, {0, "7d", "", 0, false}, {1, "", "", 0, true}, {1, "1d", "", 0, false}} {
		if name, back, err := views[c.view].Range(c.name); name != c.want || back != c.back || (err == nil) != c.ok {
			t.Errorf("%d %q: %q, %s, %v", c.view, c.name, name, back, err)
		}
	}
	for text, want := range map[string]string{
		`{}`: "cannot unmarshal",
		`[]`: "no views",
		`[{"name": "a", "whole": true, "start": "g.V()"}]`:                    "goes without start",
		`[{"start": "g.V()"}]`:                                                "needs a name",
		`[{"name": "a"}]`:                                                     "start is missing",
		`[{"name": "a", "start": "V()"}]`:                                     "must be a traversal",
		`[{"name": "a", "start": "g.V()", "time": "at"}]`:                     "go together",
		`[{"name": "a", "start": "g.V()", "time": "at", "ranges": ["soon"]}]`: "is not a range",
		`[{"name": "a", "start": "g.V()", "folow": "both()"}]`:                "unknown field",
		`[{"name": "a", "start": "g.V()"}, {"name": "a", "start": "g.V()"}]`:  "two views",
		`[] []`: "more after",
	} {
		if _, err := ParseViews([]byte(text)); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%s: %v", text, err)
		}
	}
}
