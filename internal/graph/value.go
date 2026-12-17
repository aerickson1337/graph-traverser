// Package graph reads and writes a Gremlin graph without losing type information.
package graph

import (
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"math/big"
	"sort"
	"strconv"
	"strings"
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

// Encode turns a value read from the server into its JSON form.
func Encode(in any) Value {
	for _, try := range []func(any) (Value, bool){encodeNumber, encodeSimple, encodeCollection, encodeElement} {
		if v, ok := try(in); ok {
			return v
		}
	}
	return Value{"other", fmt.Sprint(in)}
}

func encodeNumber(in any) (Value, bool) {
	switch v := in.(type) {
	case uint8:
		return Value{"byte", strconv.Itoa(int(signed(v)))}, true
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
		return Value{"bigdecimal", formatDecimal(v)}, true
	}
	return Value{}, false
}

// signed reads a byte the way Java means it. The driver hands it over unsigned.
func signed(b uint8) int8 {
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
		return Value{"date", v.UTC().Format("2006-01-02T15:04:05.000Z")}, true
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

// Decode is the inverse of Encode for every type a property or an id can hold.
func Decode(raw json.RawMessage) (any, error) {
	var head struct {
		T string          `json:"t"`
		V json.RawMessage `json:"v"`
	}
	if err := json.Unmarshal(raw, &head); err != nil {
		return nil, fmt.Errorf("bad value: %w", err)
	}
	switch head.T {
	case "list":
		return decodeItems(head.V)
	case "set":
		items, err := decodeItems(head.V)
		return NewSet(items...), err
	case "map":
		return decodeMap(head.V)
	}
	var s string
	if err := json.Unmarshal(head.V, &s); err != nil {
		return nil, fmt.Errorf("bad %s value", head.T)
	}
	return parseScalar(head.T, s)
}

func decodeItems(raw json.RawMessage) ([]any, error) {
	var items []json.RawMessage
	if err := json.Unmarshal(raw, &items); err != nil {
		return nil, fmt.Errorf("bad list: %w", err)
	}
	out := make([]any, len(items))
	for i, item := range items {
		v, err := Decode(item)
		if err != nil {
			return nil, err
		}
		out[i] = v
	}
	return out, nil
}

func decodeMap(raw json.RawMessage) (any, error) {
	var pairs [][2]json.RawMessage
	if err := json.Unmarshal(raw, &pairs); err != nil {
		return nil, fmt.Errorf("bad map: %w", err)
	}
	flat := make([]any, 0, 2*len(pairs))
	for _, p := range pairs {
		for _, side := range p {
			v, err := Decode(side)
			if err != nil {
				return nil, err
			}
			flat = append(flat, v)
		}
	}
	return toMap(flat)
}

// toMap builds a map from alternating keys and values.
func toMap(flat []any) (map[any]any, error) {
	if len(flat)%2 != 0 {
		return nil, errors.New("a map has a key without a value")
	}
	out := make(map[any]any, len(flat)/2)
	for i := 0; i < len(flat); i += 2 {
		switch flat[i].(type) {
		case []any, *Set, map[any]any:
			return nil, errors.New("map keys must be simple values")
		}
		out[flat[i]] = flat[i+1]
	}
	return out, nil
}

var errValue = errors.New("not valid")

// parsers read the text form of each scalar type but string.
var parsers = map[string]func(string) (any, error){
	"bool": func(s string) (any, error) {
		if s != "true" && s != "false" {
			return nil, errValue
		}
		return s == "true", nil
	},
	"byte": func(s string) (any, error) {
		n, err := strconv.ParseInt(s, 10, 8)
		return uint8(n), err
	},
	"short":  func(s string) (any, error) { n, err := strconv.ParseInt(s, 10, 16); return int16(n), err },
	"int":    func(s string) (any, error) { n, err := strconv.ParseInt(s, 10, 32); return int32(n), err },
	"long":   func(s string) (any, error) { return strconv.ParseInt(s, 10, 64) },
	"float":  func(s string) (any, error) { f, err := strconv.ParseFloat(s, 32); return float32(f), err },
	"double": func(s string) (any, error) { return strconv.ParseFloat(s, 64) },
	"bigint": func(s string) (any, error) {
		n, ok := new(big.Int).SetString(s, 10)
		if !ok {
			return nil, errValue
		}
		return n, nil
	},
	"bigdecimal": func(s string) (any, error) { return parseDecimal(s) },
	"uuid":       func(s string) (any, error) { return uuid.Parse(s) },
	"date":       parseDate,
	"bytes": func(s string) (any, error) {
		b, err := base64.StdEncoding.DecodeString(s)
		return &gremlingo.ByteBuffer{Data: b}, err
	},
}

func parseDate(s string) (any, error) {
	for _, layout := range []string{time.RFC3339Nano, "2006-01-02T15:04:05", "2006-01-02T15:04", "2006-01-02"} {
		if d, err := time.Parse(layout, s); err == nil {
			return d.UTC(), nil
		}
	}
	return nil, errValue
}

func parseScalar(t, s string) (any, error) {
	if t == "string" {
		return s, nil
	}
	parse, ok := parsers[t]
	if !ok {
		return nil, fmt.Errorf("values of type %q cannot be written", t)
	}
	v, err := parse(strings.TrimSpace(s))
	if err != nil {
		return nil, fmt.Errorf("%q is not a valid %s", s, t)
	}
	return v, nil
}

func formatDecimal(d *gremlingo.BigDecimal) string {
	digits := d.UnscaledValue.String()
	sign := ""
	if strings.HasPrefix(digits, "-") {
		sign, digits = "-", digits[1:]
	}
	switch scale := int(d.Scale); {
	case scale == 0:
		return sign + digits
	case scale < 0: // keep the scale: 1E+3 and 1000 are different BigDecimals
		return fmt.Sprintf("%s%sE+%d", sign, digits, -scale)
	default:
		if len(digits) <= scale {
			digits = strings.Repeat("0", scale-len(digits)+1) + digits
		}
		return sign + digits[:len(digits)-scale] + "." + digits[len(digits)-scale:]
	}
}

func parseDecimal(s string) (*gremlingo.BigDecimal, error) {
	var exp, scale int64
	if i := strings.IndexAny(s, "eE"); i >= 0 {
		n, err := strconv.ParseInt(s[i+1:], 10, 32)
		if err != nil {
			return nil, errValue
		}
		s, exp = s[:i], n
	}
	if whole, fraction, ok := strings.Cut(s, "."); ok {
		scale = int64(len(fraction))
		s = whole + fraction
	}
	n, ok := new(big.Int).SetString(s, 10)
	scale -= exp
	if !ok || scale < math.MinInt32 || scale > math.MaxInt32 {
		return nil, errValue
	}
	return &gremlingo.BigDecimal{Scale: int32(scale), UnscaledValue: *n}, nil
}
