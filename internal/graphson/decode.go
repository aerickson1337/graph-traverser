package graphson

import (
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

func fromGraphSON(raw json.RawMessage) (any, error) {
	if len(raw) == 0 {
		return nil, nil //nolint:nilnil // null is a value here
	}
	n, err := graph.ReadNode(raw, "@type", "@value")
	if err != nil {
		return nil, err
	}
	return fromNode(&n)
}

func fromNode(n *graph.Node) (any, error) {
	switch {
	case n.Typed:
		return fromTyped(n)
	case n.Kind == graph.String:
		return n.Text, nil
	case n.Kind == graph.List:
		return fromItems(n)
	case n.Kind == graph.Null:
		return nil, nil //nolint:nilnil // null is a value here
	case n.Text == "true", n.Text == "false":
		return n.Text == "true", nil
	}
	// An untyped number, as in GraphSON 1.0.
	if i, err := strconv.ParseInt(n.Text, 10, 64); err == nil {
		return i, nil
	}
	return graph.ParseScalar("double", n.Text)
}

// scalarTypes maps GraphSON's names to those of parseScalar.
var scalarTypes = map[string]string{
	"gx:Byte": "byte", "gx:Int16": "short", "g:Int32": "int", "g:Int64": "long",
	"g:Float": "float", "g:Double": "double", "gx:BigInteger": "bigint",
	"gx:BigDecimal": "bigdecimal", "g:UUID": "uuid", "gx:ByteBuffer": "bytes",
}

func fromTyped(n *graph.Node) (any, error) {
	switch n.Type {
	case "":
		return nil, errors.New("found a JSON object where a GraphSON value was expected")
	case "g:List":
		return fromItems(n)
	case "g:Set":
		items, err := fromItems(n)
		return graph.NewSet(items...), err
	case "g:Map":
		items, err := fromItems(n)
		if err != nil {
			return nil, err
		}
		return graph.ToMap(items)
	}
	return fromTypedScalar(n)
}

func fromTypedScalar(n *graph.Node) (any, error) {
	name, ok := scalarTypes[n.Type]
	isDate := n.Type == "g:Date" || n.Type == "g:Timestamp"
	switch {
	case !ok && !isDate:
		return nil, fmt.Errorf("GraphSON type %s is not supported", n.Type)
	case n.Kind != graph.String && n.Kind != graph.Literal:
		return nil, fmt.Errorf("bad %s value", n.Type)
	case isDate:
		ms, err := strconv.ParseInt(n.Text, 10, 64)
		return time.UnixMilli(ms).UTC(), err
	}
	return graph.ParseScalar(name, n.Text)
}

func fromItems(n *graph.Node) ([]any, error) {
	if n.Kind != graph.List && n.Kind != graph.Null {
		return nil, fmt.Errorf("bad %s value", n.Type)
	}
	out := make([]any, len(n.Items))
	for i := range n.Items {
		v, err := fromNode(&n.Items[i])
		if err != nil {
			return nil, err
		}
		out[i] = v
	}
	return out, nil
}
