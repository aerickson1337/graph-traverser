// Package graphtest has test data that several packages use.
package graphtest

import (
	"math"
	"math/big"
	"time"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"
	"github.com/google/uuid"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// Values has one of every type that can be stored and read back.
func Values() map[string]any {
	huge, _ := new(big.Int).SetString("123456789012345678901234567890", 10)
	return map[string]any{
		"string": "hé \"quoted\"\n<b>", "empty": "", "bool": true,
		"byte": uint8(0xFE), "short": int16(-7), "int": int32(5), "long": int64(5),
		"bigLong": int64(math.MaxInt64), "float": float32(0.1), "double": 0.1, "wholeDouble": float64(3),
		"inf": math.Inf(-1), "bigint": huge,
		"decimal":  &gremlingo.BigDecimal{Scale: 2, UnscaledValue: *big.NewInt(-5)},
		"uuid":     uuid.MustParse("6ba7b810-9dad-11d1-80b4-00c04fd430c8"),
		"date":     time.UnixMilli(1700000000123).UTC(),
		"list":     []any{"a", int32(1), int64(1), []any{true}},
		"set":      graph.NewSet("x", int64(2)),
		"withNull": []any{int32(1), nil},
		"oldDate":  time.UnixMilli(-99999999999999).UTC(), "farDate": time.UnixMilli(999999999999999).UTC(),
		"map": map[any]any{"k": int64(1), int32(2): []any{"v"}},
	}
}

// Props has the same as properties, one for each.
func Props() []graph.Prop {
	var out []graph.Prop
	for k, v := range Values() {
		out = append(out, graph.Prop{Key: k, Value: v})
	}
	graph.SortProps(out)
	return out
}
