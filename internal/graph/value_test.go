package graph

import (
	"bytes"
	"encoding/json"
	"math"
	"math/big"
	"reflect"
	"strings"
	"testing"
	"time"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"
	"github.com/google/uuid"
)

func samples() map[string]any {
	huge, _ := new(big.Int).SetString("123456789012345678901234567890", 10)
	return map[string]any{
		"string": "hé \"quoted\"\n<b>", "empty": "", "bool": true,
		"byte": uint8(0xFE), "short": int16(-7), "int": int32(5), "long": int64(5),
		"bigLong": int64(math.MaxInt64), "float": float32(0.1), "double": 0.1, "wholeDouble": float64(3),
		"inf": math.Inf(-1), "bigint": huge,
		"decimal": &gremlingo.BigDecimal{Scale: 2, UnscaledValue: *big.NewInt(-5)},
		"uuid":    uuid.MustParse("6ba7b810-9dad-11d1-80b4-00c04fd430c8"),
		"date":    time.UnixMilli(1700000000123).UTC(),
		"list":    []any{"a", int32(1), int64(1), []any{true}},
		"set":     NewSet("x", int64(2)),
		"map":     map[any]any{"k": int64(1), int32(2): []any{"v"}},
	}
}

func TestValueRoundTrip(t *testing.T) {
	for name, want := range samples() {
		raw, err := json.Marshal(Encode(want))
		if err != nil {
			t.Fatal(err)
		}
		got, err := Decode(raw)
		if err != nil {
			t.Errorf("%s: %v", name, err)
		} else if !reflect.DeepEqual(Encode(got), Encode(want)) {
			t.Errorf("%s: got %#v, want %#v", name, got, want)
		}
	}
}

func TestDecodeRejects(t *testing.T) {
	for _, raw := range []string{
		`{"t":"int","v":"2147483648"}`, `{"t":"int","v":"1.5"}`, `{"t":"int","v":""}`, `{"t":"byte","v":"200"}`,
		`{"t":"bool","v":"yes"}`, `{"t":"date","v":"soon"}`, `{"t":"uuid","v":"x"}`, `{"t":"other","v":"x"}`,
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
		if err != nil || formatDecimal(d) != s {
			t.Errorf("%s became %v", s, d)
		}
	}
	if d, err := parseDecimal("1.5E-2147483648"); err == nil {
		t.Errorf("a scale that does not fit became %d", d.Scale)
	}
}

func TestGraphSONRoundTrip(t *testing.T) {
	v := &Vertex{ID: int64(1), Label: "person"}
	for k, val := range samples() {
		v.Props = append(v.Props, Prop{ID: int64(len(v.Props)), Key: k, Value: val})
	}
	v.Props = append(v.Props, Prop{ID: "m", Key: "withMeta", Value: "x", Meta: []Prop{{Key: "since", Value: int32(3)}}})
	sortProps(v.Props)
	w := &Vertex{ID: "two", Label: "person"}
	e := &Edge{ID: int32(9), Label: "knows", Out: int64(1), In: "two", Props: []Prop{{Key: "weight", Value: 0.5}}}
	var buf bytes.Buffer
	if err := WriteGraphSON(&buf, []*Vertex{v, w}, []*Edge{e}); err != nil {
		t.Fatal(err)
	}
	vs, es, err := ReadGraphSON(&buf)
	if err != nil {
		t.Fatal(err)
	}
	if len(vs) != 2 || len(es) != 1 || !sameProps(vs[0].Props, v.Props) || !reflect.DeepEqual(es[0], e) {
		t.Fatalf("got %+v %+v", vs, es)
	}
	for _, p := range vs[0].Props {
		if p.Key == "withMeta" && (len(p.Meta) != 1 || p.Meta[0].Value != int32(3)) {
			t.Errorf("meta-properties were lost: %+v", p)
		}
	}
}

func TestReadGraphSONRejects(t *testing.T) {
	for name, in := range map[string]string{
		"empty": "", "not json": "hello", "no id": `{"label":"x"}`,
		"duplicate": `{"id":1,"label":"a"}{"id":1,"label":"a"}`,
		"dangling":  `{"id":1,"label":"a","outE":{"e":[{"id":2,"inV":7}]}}`,
	} {
		if _, _, err := ReadGraphSON(strings.NewReader(in)); err == nil {
			t.Errorf("%s was accepted", name)
		}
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
