// Package inspect says what is in a graph, and what became of it, in few words: for
// the commands that a person or a coding agent runs in a terminal.
package inspect

import (
	"encoding/json"
	"fmt"
	"strings"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

var numbers = map[string]bool{"byte": true, "short": true, "int": true, "long": true, "float": true, "double": true, "bigint": true, "bigdecimal": true}

// Plain is a value as ordinary JSON. Numbers keep all their digits, so text and
// numbers can be told apart, but not one kind of number from another.
func Plain(v graph.Value) json.RawMessage { return json.RawMessage(plain(v)) }

func plain(v graph.Value) string {
	switch x := v.V.(type) {
	case nil:
		return "null"
	case string:
		if (numbers[v.T] || v.T == "bool") && json.Valid([]byte(x)) {
			return x
		}
		return quote(x) // also NaN, which JSON has no number for
	case []graph.Value:
		return "[" + joined(x, plain) + "]"
	case [][2]graph.Value:
		return object(x)
	case map[string]any:
		return element(x)
	}
	return quote(fmt.Sprint(v.V))
}

// object is a map as a JSON object, or as a list of pairs if two of its keys, such as the
// number 1 and the text "1", would read the same.
func object(pairs [][2]graph.Value) string {
	seen := map[string]bool{}
	for _, p := range pairs {
		seen[text(p[0])] = true
	}
	if len(seen) < len(pairs) {
		return "[" + joined(pairs, func(p [2]graph.Value) string { return "[" + plain(p[0]) + "," + plain(p[1]) + "]" }) + "]"
	}
	return "{" + joined(pairs, func(p [2]graph.Value) string { return quote(text(p[0])) + ":" + plain(p[1]) }) + "}"
}

func joined[T any](list []T, as func(T) string) string {
	out := make([]string, len(list))
	for i, x := range list {
		out[i] = as(x)
	}
	return strings.Join(out, ",")
}

// element is a vertex, an edge or a property, as a query gives it: without its properties.
func element(parts map[string]any) string {
	var out []string
	for _, k := range []string{"id", "label", "out", "in", "key", "value"} {
		part, ok := parts[k]
		if !ok {
			continue
		}
		if v, ok := part.(graph.Value); ok {
			out = append(out, quote(k)+":"+plain(v))
		} else {
			out = append(out, quote(k)+":"+quote(fmt.Sprint(part)))
		}
	}
	return "{" + strings.Join(out, ",") + "}"
}

// quote is a text as JSON, with < and & as they are.
func quote(s string) string {
	var b strings.Builder
	enc := json.NewEncoder(&b)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(s); err != nil {
		panic(err) // a text always encodes
	}
	return strings.TrimSuffix(b.String(), "\n")
}

// text is a value without quotes, for ids and keys.
func text(v graph.Value) string {
	if s, ok := v.V.(string); ok {
		return s
	}
	return plain(v)
}

const longest = 200 // characters of one value in text

// short is a value for text: dates without quotes, and long ones cut.
func short(v graph.Value) string {
	if v.T == "date" || v.T == "uuid" {
		return text(v)
	}
	s := []rune(plain(v))
	if len(s) > longest {
		return string(s[:longest]) + fmt.Sprintf("… (%d characters)", len(s))
	}
	return string(s)
}

// properties lists the properties as key: value, those with several values as a list.
func properties(props []graph.Prop) string {
	var out []string
	for _, k := range keys(props) {
		out = append(out, k+": "+valuesText(valuesOf(props, k)))
	}
	return strings.Join(out, ", ")
}

func valuesText(values []graph.Value) string {
	if len(values) == 1 {
		return short(values[0])
	}
	out := make([]string, len(values))
	for i, v := range values {
		out[i] = short(v)
	}
	return "[" + strings.Join(out, ", ") + "]"
}

// keys lists the keys of properties once each, in order.
func keys(props []graph.Prop) []string {
	var out []string
	seen := map[string]bool{}
	for _, p := range props {
		if !seen[p.Key] {
			seen[p.Key] = true
			out = append(out, p.Key)
		}
	}
	return out
}

func valuesOf(props []graph.Prop, key string) []graph.Value {
	var out []graph.Value
	for _, p := range props {
		if p.Key == key {
			out = append(out, graph.Encode(p.Value))
		}
	}
	return out
}

// jsonOf is an element as ordinary JSON: its id and label, the ends of an edge, and its properties.
func jsonOf(id any, label string, ends []any, props []graph.Prop) map[string]any {
	out := map[string]any{"id": Plain(graph.Encode(id)), "label": label}
	if len(ends) == 2 {
		out["out"], out["in"] = Plain(graph.Encode(ends[0])), Plain(graph.Encode(ends[1]))
	}
	values := map[string]any{}
	for _, k := range keys(props) {
		if vs := valuesOf(props, k); len(vs) == 1 {
			values[k] = Plain(vs[0])
		} else {
			list := make([]json.RawMessage, len(vs))
			for i, v := range vs {
				list[i] = Plain(v)
			}
			values[k] = list
		}
	}
	out["properties"] = values
	return out
}
