package graphson

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

func fromGraphSON(raw json.RawMessage) (any, error) {
	raw = bytes.TrimSpace(raw)
	if len(raw) == 0 || bytes.Equal(raw, []byte("null")) {
		return nil, nil //nolint:nilnil // null is a value here
	}
	switch raw[0] {
	case '"':
		return unquote(raw)
	case 't', 'f':
		return raw[0] == 't', nil
	case '{':
		return fromTyped(raw)
	case '[':
		return fromItems(raw)
	}
	// An untyped number, as in GraphSON 1.0.
	if n, err := strconv.ParseInt(string(raw), 10, 64); err == nil {
		return n, nil
	}
	return graph.ParseScalar("double", string(raw))
}

func unquote(raw json.RawMessage) (string, error) {
	var s string
	err := json.Unmarshal(raw, &s)
	return s, err
}

// scalarTypes maps GraphSON's names to those of parseScalar.
var scalarTypes = map[string]string{
	"gx:Byte": "byte", "gx:Int16": "short", "g:Int32": "int", "g:Int64": "long",
	"g:Float": "float", "g:Double": "double", "gx:BigInteger": "bigint",
	"gx:BigDecimal": "bigdecimal", "g:UUID": "uuid", "gx:ByteBuffer": "bytes",
}

func fromTyped(raw json.RawMessage) (any, error) {
	var t struct {
		Type  string          `json:"@type"`
		Value json.RawMessage `json:"@value"`
	}
	if err := json.Unmarshal(raw, &t); err != nil {
		return nil, err
	}
	switch t.Type {
	case "":
		return nil, errors.New("found a JSON object where a GraphSON value was expected")
	case "g:List":
		return fromItems(t.Value)
	case "g:Set":
		items, err := fromItems(t.Value)
		return graph.NewSet(items...), err
	case "g:Map":
		items, err := fromItems(t.Value)
		if err != nil {
			return nil, err
		}
		return graph.ToMap(items)
	}
	return fromTypedScalar(t.Type, t.Value)
}

func fromTypedScalar(kind string, raw json.RawMessage) (any, error) {
	text := string(raw)
	if strings.HasPrefix(text, `"`) {
		var err error
		if text, err = unquote(raw); err != nil {
			return nil, err
		}
	}
	if kind == "g:Date" || kind == "g:Timestamp" {
		ms, err := strconv.ParseInt(text, 10, 64)
		return time.UnixMilli(ms).UTC(), err
	}
	name, ok := scalarTypes[kind]
	if !ok {
		return nil, fmt.Errorf("GraphSON type %s is not supported", kind)
	}
	return graph.ParseScalar(name, text)
}

func fromItems(raw json.RawMessage) ([]any, error) {
	var items []json.RawMessage
	if err := json.Unmarshal(raw, &items); err != nil {
		return nil, err
	}
	out := make([]any, len(items))
	for i, item := range items {
		v, err := fromGraphSON(item)
		if err != nil {
			return nil, err
		}
		out[i] = v
	}
	return out, nil
}
