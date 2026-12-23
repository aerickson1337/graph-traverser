package gremlin

import (
	"errors"
	"strings"
	"testing"
	"time"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// TestViewParameters checks that the text of a view's query stays the same from read
// to read, except where the server takes no parameters, as Neptune.
func TestViewParameters(t *testing.T) {
	for _, takes := range []bool{true, false} {
		var texts []string
		run := func(query string, _ *gremlingo.RequestOptionsBuilder, _ func(any)) error {
			texts = append(texts, query)
			if !takes && strings.Contains(query, "gte("+sinceParam+")") {
				return errors.New("no such variable")
			}
			return nil
		}
		r := &ViewReader{View: &graph.View{Time: "at"}, Limit: 5}
		as, date, err := timeLike(int64(1782125520000))
		if err != nil {
			t.Fatal(err)
		}
		for i := range 3 {
			if _, err := r.ask(run, "g.V()", form{time: as, date: date}, time.UnixMilli(int64(1000+i))); err != nil {
				t.Fatal(err)
			}
		}
		if takes && (len(texts) != 3 || texts[0] != texts[1] || texts[1] != texts[2]) {
			t.Errorf("the texts differ: %q", texts)
		}
		// Refused once, and from then on not tried again.
		if !takes && (len(texts) != 4 || !strings.Contains(texts[1], "gte(1000L)") || !strings.Contains(texts[3], "gte(1002L)")) {
			t.Errorf("without parameters: %q", texts)
		}
	}
}
