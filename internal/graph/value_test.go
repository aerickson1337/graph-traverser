package graph

import (
	"encoding/json"
	"reflect"
	"testing"
	"time"
)

func TestDecodeRejects(t *testing.T) {
	for _, raw := range []string{
		`{"t":"int","v":"2147483648"}`, `{"t":"int","v":"1.5"}`, `{"t":"int","v":""}`, `{"t":"byte","v":"200"}`,
		`{"t":"bool","v":"yes"}`, `{"t":"date","v":"soon"}`, `{"t":"date","v":"+soon-01-01"}`, `{"t":"uuid","v":"x"}`, `{"t":"nope","v":"x"}`,
		`{"t":"int","v":5}`, `{"t":"map","v":[[{"t":"list","v":[]},{"t":"int","v":"1"}]]}`, `[]`,
	} {
		if v, err := Decode(json.RawMessage(raw)); err == nil {
			t.Errorf("%s was accepted as %#v", raw, v)
		}
	}
}

func TestDecimalKeepsScale(t *testing.T) {
	for _, s := range []string{"1.50", "-0.05", "0", "1E+3", "1000"} {
		d, err := parseDecimal(s)
		if err != nil || FormatDecimal(d) != s {
			t.Errorf("%s became %v", s, d)
		}
	}
	if d, err := parseDecimal("1.5E-2147483648"); err == nil {
		t.Errorf("a scale that does not fit became %d", d.Scale)
	}
}

func TestTouched(t *testing.T) {
	p := func(k string, v any) Prop { return Prop{Key: k, Value: v} }
	c := &Change{Base: []Prop{p("a", "1"), p("b", "1")}, Want: []Prop{p("a", "2"), p("b", "1"), p("c", "new")}}
	// The app changed b, which the editor left alone: no conflict, and b is not written.
	keys, conflicts := c.touched([]Prop{p("a", "1"), p("b", "9")})
	if !reflect.DeepEqual(keys, []string{"a", "c"}) || len(conflicts) != 0 {
		t.Errorf("got %v %v", keys, conflicts)
	}
	_, conflicts = c.touched([]Prop{p("a", "7"), p("b", "1"), p("c", "theirs")})
	if !reflect.DeepEqual(conflicts, []string{"a", "c"}) {
		t.Errorf("got conflicts %v", conflicts)
	}
	// Same text, other type, is a change.
	c = &Change{Base: []Prop{p("n", int32(1))}, Want: []Prop{p("n", int64(1))}}
	if keys, _ = c.touched(c.Base); len(keys) != 1 {
		t.Error("a type change was not noticed")
	}
}

func TestFormats(t *testing.T) {
	for want, d := range map[string]time.Time{
		"1970-01-01T00:00:00.005Z":    time.UnixMilli(5),
		"+033658-09-27T01:46:39.999Z": time.UnixMilli(999999999999999),
	} {
		if got := formatDate(d); got != want {
			t.Errorf("got %s, want %s", got, want)
		}
	}
	for want, d := range map[string]time.Duration{"PT0S": 0, "PT1H30M": 90 * time.Minute, "PT0.5S": time.Second / 2, "PT-5S": -5 * time.Second} {
		if got := formatDuration(d); got != want {
			t.Errorf("got %s, want %s", got, want)
		}
	}
}
