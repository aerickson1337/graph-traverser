package graph_test

import (
	"encoding/json"
	"reflect"
	"testing"

	"github.com/aerickson1337/graph-traverser/internal/graph"
	"github.com/aerickson1337/graph-traverser/internal/graphtest"
)

func TestValueRoundTrip(t *testing.T) {
	for name, want := range graphtest.Values() {
		raw, err := json.Marshal(graph.Encode(want))
		if err != nil {
			t.Fatal(err)
		}
		got, err := graph.Decode(raw)
		if err != nil {
			t.Errorf("%s: %v", name, err)
		} else if !reflect.DeepEqual(graph.Encode(got), graph.Encode(want)) {
			t.Errorf("%s: got %#v, want %#v", name, got, want)
		}
	}
}

// An edit sends back everything the element has, also what it does not change.
func TestOpaqueValuesCanBeLeftAlone(t *testing.T) {
	raw, err := json.Marshal(graph.Encode(graph.Opaque{Text: "DAYS"}))
	if err != nil {
		t.Fatal(err)
	}
	if got, err := graph.Decode(raw); err != nil || !graph.Same(got, graph.Opaque{Text: "DAYS"}) {
		t.Errorf("got %#v, %v", got, err)
	}
}
