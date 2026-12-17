package graphson

import (
	"cmp"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"maps"
	"math"
	"math/big"
	"slices"
	"strconv"
	"time"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"
	"github.com/google/uuid"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

type typed struct {
	Type  string `json:"@type"`
	Value any    `json:"@value"`
}

func toGraphSON(in any) (any, error) {
	if n, ok := numberToGraphSON(in); ok {
		return n, nil
	}
	switch v := in.(type) {
	case nil, string, bool:
		return v, nil
	case uuid.UUID:
		return typed{"g:UUID", v.String()}, nil
	case time.Time:
		return typed{"g:Date", v.UnixMilli()}, nil
	case *gremlingo.ByteBuffer:
		return typed{"gx:ByteBuffer", base64.StdEncoding.EncodeToString(v.Data)}, nil
	case gremlingo.Set:
		return listToGraphSON("g:Set", sorted(v.ToSlice()))
	case []any:
		return listToGraphSON("g:List", v)
	case map[any]any:
		return listToGraphSON("g:Map", inOrder(v))
	}
	return nil, fmt.Errorf("values of type %T cannot be exported", in)
}

func numberToGraphSON(in any) (typed, bool) {
	switch v := in.(type) {
	case uint8:
		return typed{"gx:Byte", graph.Signed(v)}, true
	case int16:
		return typed{"gx:Int16", v}, true
	case int32:
		return typed{"g:Int32", v}, true
	case int, int64:
		return typed{"g:Int64", v}, true
	case float32:
		return typed{"g:Float", jsonFloat(float64(v), 32)}, true
	case float64:
		return typed{"g:Double", jsonFloat(v, 64)}, true
	case *big.Int:
		return typed{"gx:BigInteger", v}, true
	case *gremlingo.BigDecimal:
		return typed{"gx:BigDecimal", json.Number(graph.FormatDecimal(v))}, true
	}
	return typed{}, false
}

func listToGraphSON(name string, items []any) (any, error) {
	out := make([]any, len(items))
	for i, item := range items {
		v, err := toGraphSON(item)
		if err != nil {
			return nil, err
		}
		out[i] = v
	}
	return typed{name, out}, nil
}

func jsonFloat(f float64, bits int) any {
	switch {
	case math.IsNaN(f):
		return "NaN"
	case math.IsInf(f, 1):
		return "Infinity"
	case math.IsInf(f, -1):
		return "-Infinity"
	}
	return json.Number(strconv.FormatFloat(f, 'g', -1, bits))
}

// sorted and inOrder make two exports of the same graph the same, since sets and
// maps arrive in any order.
func sorted(items []any) []any {
	return slices.SortedFunc(slices.Values(items), func(a, b any) int { return cmp.Compare(graph.Key(a), graph.Key(b)) })
}

func inOrder(m map[any]any) []any {
	flat := make([]any, 0, len(m)*2)
	for _, k := range sorted(slices.Collect(maps.Keys(m))) {
		flat = append(flat, k, m[k])
	}
	return flat
}
