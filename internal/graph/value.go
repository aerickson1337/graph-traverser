// Package graph is the model: values, elements, edits and schemas, whatever
// database or file they come from.
package graph

import (
	"encoding/base64"
	"encoding/json"
	"fmt"
	"math/big"
	"reflect"
	"sort"
	"strconv"
	"time"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"
	"github.com/google/uuid"
)

// Value is the JSON form of a Gremlin value. Scalars travel as strings next to
// their type, because JavaScript numbers cannot hold every int64 and because an
// id of Long 1 is a different id from Integer 1 on some graphs.
type Value struct {
	T string `json:"t"`
	V any    `json:"v"`
}

// Key identifies a value, type included.
func (v Value) Key() string {
	if s, ok := v.V.(string); ok {
		return v.T + ":" + s
	}
	b, err := json.Marshal(v)
	if err != nil { // Encode only builds values that marshal
		return v.T
	}
	return string(b)
}

// Set is a Gremlin set. The driver's own SimpleSet panics on members that Go
// cannot compare, such as lists. It is a pointer to a struct and not a slice
// because the driver writes every slice type as a list.
type Set struct{ items []any }

// NewSet returns a set of items, which must not repeat.
func NewSet(items ...any) *Set { return &Set{items} }

// ToSlice implements gremlingo.Set.
func (s *Set) ToSlice() []any { return s.items }

// Same reports whether two values are equal, type included.
func Same(a, b any) bool { return reflect.DeepEqual(Encode(a), Encode(b)) }

// Key identifies a value, type included, for use in maps.
func Key(v any) string { return Encode(v).Key() }

// Encode turns a value read from the server into its JSON form.
func Encode(in any) Value {
	for _, try := range []func(any) (Value, bool){encodeNumber, encodeSimple, encodeCollection, encodeElement} {
		if v, ok := try(in); ok {
			return v
		}
	}
	return Value{other, fmt.Sprint(in)}
}

// Opaque stands for a value of a type that cannot be read from the database,
// such as a Java enum. Its text can be shown, but it cannot be written back.
type Opaque struct{ Text string }

const other = "other"

func (o Opaque) String() string { return o.Text }

func encodeNumber(in any) (Value, bool) {
	switch v := in.(type) {
	case uint8:
		return Value{"byte", strconv.Itoa(int(Signed(v)))}, true
	case int16:
		return Value{"short", strconv.Itoa(int(v))}, true
	case int32:
		return Value{"int", strconv.Itoa(int(v))}, true
	case int:
		return Value{"long", strconv.Itoa(v)}, true
	case int64:
		return Value{"long", strconv.FormatInt(v, 10)}, true
	case float32:
		return Value{"float", strconv.FormatFloat(float64(v), 'g', -1, 32)}, true
	case float64:
		return Value{"double", strconv.FormatFloat(v, 'g', -1, 64)}, true
	case *big.Int:
		return Value{"bigint", v.String()}, true
	case *gremlingo.BigDecimal:
		return Value{"bigdecimal", FormatDecimal(v)}, true
	}
	return Value{}, false
}

// Signed reads a byte the way Java means it. The driver hands it over unsigned.
func Signed(b uint8) int8 {
	return int8(b) //nolint:gosec // keeping the bits is the point
}

func encodeSimple(in any) (Value, bool) {
	switch v := in.(type) {
	case nil:
		return Value{"null", nil}, true
	case string:
		return Value{"string", v}, true
	case bool:
		return Value{"bool", strconv.FormatBool(v)}, true
	case uuid.UUID:
		return Value{"uuid", v.String()}, true
	case time.Time:
		return Value{"date", formatDate(v)}, true
	case time.Duration:
		return Value{other, formatDuration(v)}, true
	case *gremlingo.ByteBuffer:
		return Value{"bytes", base64.StdEncoding.EncodeToString(v.Data)}, true
	}
	return Value{}, false
}

func encodeCollection(in any) (Value, bool) {
	switch v := in.(type) {
	case gremlingo.Set:
		// Sorted, because sets arrive in any order and must still compare equal.
		items := encodeAll(v.ToSlice())
		sort.Slice(items, func(i, j int) bool { return items[i].Key() < items[j].Key() })
		return Value{"set", items}, true
	case []any:
		return Value{"list", encodeAll(v)}, true
	case map[any]any:
		pairs := make([][2]Value, 0, len(v))
		for k, val := range v {
			pairs = append(pairs, [2]Value{Encode(k), Encode(val)})
		}
		sort.Slice(pairs, func(i, j int) bool { return pairs[i][0].Key() < pairs[j][0].Key() })
		return Value{"map", pairs}, true
	}
	return Value{}, false
}

func encodeElement(in any) (Value, bool) {
	switch v := in.(type) {
	case *gremlingo.Vertex:
		return Value{"vertex", map[string]any{"id": Encode(v.Id), "label": v.Label}}, true
	case *gremlingo.Edge:
		return Value{"edge", map[string]any{
			"id": Encode(v.Id), "label": v.Label,
			"out": Encode(v.OutV.Id), "in": Encode(v.InV.Id),
		}}, true
	case *gremlingo.VertexProperty:
		return Value{"property", map[string]any{"key": v.Key, "value": Encode(v.Value)}}, true
	case *gremlingo.Property:
		return Value{"property", map[string]any{"key": v.Key, "value": Encode(v.Value)}}, true
	case *gremlingo.Path:
		return Value{"path", encodeAll(v.Objects)}, true
	}
	return Value{}, false
}

func encodeAll(in []any) []Value {
	out := make([]Value, len(in))
	for i, v := range in {
		out[i] = Encode(v)
	}
	return out
}
