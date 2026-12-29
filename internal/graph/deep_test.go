package graph_test

import (
	"encoding/json"
	"runtime"
	"strings"
	"testing"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

func nested(depth int, text string) json.RawMessage {
	return json.RawMessage(strings.Repeat(`{"t":"list","v":[`, depth) + `{"t":"string","v":"` + text + `"}` + strings.Repeat(`]}`, depth))
}

func allocated(f func()) uint64 {
	var before, after runtime.MemStats
	runtime.ReadMemStats(&before)
	f()
	runtime.ReadMemStats(&after)
	return after.TotalAlloc - before.TotalAlloc
}

// Every level once held a copy of all that was inside it, so that a request of 1 MB
// took hundreds.
func TestDecodeMemoryDoesNotGrowWithDepth(t *testing.T) {
	text := strings.Repeat("a", 1<<20)
	use := func(depth int) uint64 {
		return allocated(func() {
			if _, err := graph.Decode(nested(depth, text)); err != nil {
				t.Fatal(err)
			}
		})
	}
	if flat, deep := use(1), use(50); deep > 2*flat {
		t.Errorf("50 levels took %d KB, and 1 took %d KB", deep>>10, flat>>10)
	}
}

func TestDecodeRefusesTooDeep(t *testing.T) {
	for name, raw := range map[string]json.RawMessage{
		"lists":    nested(4000, "x"),
		"brackets": json.RawMessage(`{"t":"list","v":` + strings.Repeat("[", 1<<20)),
		"skipped":  json.RawMessage(`{"other":` + strings.Repeat("[", 1<<20)),
	} {
		if _, err := graph.Decode(raw); err == nil || !strings.Contains(err.Error(), "too deep") {
			t.Errorf("%s: got %v", name, err)
		}
	}
}

func TestDecodeForms(t *testing.T) {
	for raw, want := range map[string]any{
		`{"v":[{"v":"1","t":"int"}],"t":"list"}`: []any{int32(1)}, // the keys in the other order
		`{"t":"list","v":null}`:                  []any{},
		`{"t":"null"}`:                           nil,
		`{"t":"null","v":null}`:                  nil,
		`{ "t" : "string" , "v" : "a\u00e9\"" , "more" : [ { } ] }`:      "aé\"",
		`{"t":"map","v":[[{"t":"string","v":"k"},{"t":"list","v":[]}]]}`: map[any]any{"k": []any{}},
		`{"t":"map","v":[]}`: map[any]any{},
		`{"t":"set","v":[{"t":"map","v":[[{"t":"int","v":"1"},{"t":"null"}]]}]}`: graph.NewSet(map[any]any{int32(1): nil}),
	} {
		if got, err := graph.Decode(json.RawMessage(raw)); err != nil || !graph.Same(got, want) {
			t.Errorf("%s: got %#v, %v", raw, got, err)
		}
	}
	for _, raw := range []string{
		``, `null`, `5`, `"x"`, `{}`, `{"t":"list"}`, `{"t":"int"}`, `{"t":"list","v":"x"}`, `{"t":"list","v":{"t":"list","v":[]}}`,
		`{"t":"list","v":[null]}`, `{"t":"list","v":[5]}`, `{"t":5,"v":"x"}`, `{"t":"string","v":["x"]}`, `{"t":"string","v":true}`,
		`{"t":"string","v":{"t":"string","v":"x"}}`, `{"t":"map","v":[[{"t":"int","v":"1"}]]}`, `{"t":"map","v":[{"t":"int","v":"1"}]}`,
		`{"t":"string","v":"x"`, `{"t":"vertex","v":{"id":{"t":"int","v":"1"},"label":"x"}}`,
	} {
		if got, err := graph.Decode(json.RawMessage(raw)); err == nil {
			t.Errorf("%s was accepted as %#v", raw, got)
		}
	}
}
