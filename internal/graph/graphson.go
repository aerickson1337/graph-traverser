package graph

import (
	"bufio"
	"bytes"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"math/big"
	"strconv"
	"strings"
	"time"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"
	"github.com/google/uuid"
)

// This file reads and writes GraphSON 3.0 adjacency lists, the format that
// TinkerPop's own g.io() uses, so exports also load without this viewer.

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
		return listToGraphSON("g:Set", v.ToSlice())
	case []any:
		return listToGraphSON("g:List", v)
	case map[any]any:
		flat := make([]any, 0, len(v)*2)
		for k, val := range v {
			flat = append(flat, k, val)
		}
		return listToGraphSON("g:Map", flat)
	}
	return nil, fmt.Errorf("values of type %T cannot be exported", in)
}

func numberToGraphSON(in any) (typed, bool) {
	switch v := in.(type) {
	case uint8:
		return typed{"gx:Byte", signed(v)}, true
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
		return typed{"gx:BigDecimal", json.Number(formatDecimal(v))}, true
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
	return parseScalar("double", string(raw))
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
		return NewSet(items...), err
	case "g:Map":
		items, err := fromItems(t.Value)
		if err != nil {
			return nil, err
		}
		return toMap(items)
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
	return parseScalar(name, text)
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

// adjacency collects the edges of each vertex by label. Keys are vertex ids.
type adjacency map[string]map[string][]any

func (a adjacency) add(vertex any, label string, edge any) {
	key := Encode(vertex).Key()
	if a[key] == nil {
		a[key] = map[string][]any{}
	}
	a[key][label] = append(a[key][label], edge)
}

func (a adjacency) addTo(line map[string]any, name string, vertex any) {
	if edges := a[Encode(vertex).Key()]; edges != nil {
		line[name] = edges
	}
}

// WriteGraphSON writes one vertex per line, each with its edges in both directions.
func WriteGraphSON(w io.Writer, vertices []*Vertex, edges []*Edge) error {
	outE, inE := adjacency{}, adjacency{}
	for _, e := range edges {
		if err := writeEdge(e, outE, inE); err != nil {
			return fmt.Errorf("edge %v: %w", e.ID, err)
		}
	}
	buf := bufio.NewWriter(w)
	enc := json.NewEncoder(buf)
	enc.SetEscapeHTML(false)
	for _, v := range vertices {
		line, err := vertexLine(v)
		if err != nil {
			return fmt.Errorf("vertex %v: %w", v.ID, err)
		}
		outE.addTo(line, "outE", v.ID)
		inE.addTo(line, "inE", v.ID)
		if encErr := enc.Encode(line); encErr != nil {
			return encErr
		}
	}
	return buf.Flush()
}

func writeEdge(e *Edge, outE, inE adjacency) error {
	id, err := toGraphSON(e.ID)
	if err != nil {
		return err
	}
	from, err := toGraphSON(e.Out)
	if err != nil {
		return err
	}
	to, err := toGraphSON(e.In)
	if err != nil {
		return err
	}
	props, err := propsToGraphSON(e.Props)
	if err != nil {
		return err
	}
	out, in := map[string]any{"id": id, "inV": to}, map[string]any{"id": id, "outV": from}
	if len(props) > 0 {
		out["properties"], in["properties"] = props, props
	}
	outE.add(e.Out, e.Label, out)
	inE.add(e.In, e.Label, in)
	return nil
}

func propsToGraphSON(in []Prop) (map[string]any, error) {
	out := make(map[string]any, len(in))
	for _, p := range in {
		v, err := toGraphSON(p.Value)
		if err != nil {
			return nil, fmt.Errorf("property %s: %w", p.Key, err)
		}
		out[p.Key] = v
	}
	return out, nil
}

func vertexLine(v *Vertex) (map[string]any, error) {
	id, err := toGraphSON(v.ID)
	if err != nil {
		return nil, err
	}
	line := map[string]any{"id": id, "label": v.Label}
	props := map[string][]any{}
	for _, p := range v.Props {
		item, err := vertexProp(p)
		if err != nil {
			return nil, fmt.Errorf("property %s: %w", p.Key, err)
		}
		props[p.Key] = append(props[p.Key], item)
	}
	if len(props) > 0 {
		line["properties"] = props
	}
	return line, nil
}

func vertexProp(p Prop) (map[string]any, error) {
	id, err := toGraphSON(p.ID)
	if err != nil {
		return nil, err
	}
	value, err := toGraphSON(p.Value)
	if err != nil {
		return nil, err
	}
	item := map[string]any{"id": id, "value": value}
	if len(p.Meta) > 0 {
		if item["properties"], err = propsToGraphSON(p.Meta); err != nil {
			return nil, err
		}
	}
	return item, nil
}

type jsonEdge struct {
	ID         json.RawMessage            `json:"id"`
	InV        json.RawMessage            `json:"inV"`
	Properties map[string]json.RawMessage `json:"properties"`
}

type jsonVertexProp struct {
	Value      json.RawMessage            `json:"value"`
	Properties map[string]json.RawMessage `json:"properties"`
}

type jsonVertex struct {
	ID         json.RawMessage             `json:"id"`
	Label      string                      `json:"label"`
	OutE       map[string][]jsonEdge       `json:"outE"`
	Properties map[string][]jsonVertexProp `json:"properties"`
}

// ReadGraphSON parses an adjacency list, either one vertex per line or wrapped
// in {"vertices": [...]}. It checks the whole file, so a bad file is refused
// before anything is written.
func ReadGraphSON(r io.Reader) ([]*Vertex, []*Edge, error) {
	lines, err := readLines(r)
	if err != nil {
		return nil, nil, err
	}
	known := map[string]bool{}
	vertices := make([]*Vertex, 0, len(lines))
	var edges []*Edge
	for _, l := range lines {
		v, err := l.vertex()
		if err != nil {
			return nil, nil, fmt.Errorf("vertex %s: %w", l.ID, err)
		}
		key := Encode(v.ID).Key()
		if known[key] {
			return nil, nil, fmt.Errorf("vertex id %v appears twice", v.ID)
		}
		known[key] = true
		out, err := l.edges(v.ID)
		if err != nil {
			return nil, nil, fmt.Errorf("an edge of vertex %s: %w", l.ID, err)
		}
		vertices = append(vertices, v)
		edges = append(edges, out...)
	}
	for _, e := range edges {
		if !known[Encode(e.In).Key()] {
			return nil, nil, fmt.Errorf("edge %v points to vertex %v, which is not in the file", e.ID, e.In)
		}
	}
	return vertices, edges, nil
}

func readLines(r io.Reader) ([]jsonVertex, error) {
	dec := json.NewDecoder(r)
	var lines []jsonVertex
	for n := 1; ; n++ {
		var item struct {
			jsonVertex
			Vertices []jsonVertex `json:"vertices"`
		}
		err := dec.Decode(&item)
		switch {
		case errors.Is(err, io.EOF) && len(lines) == 0:
			return nil, errors.New("the file has no vertices")
		case errors.Is(err, io.EOF):
			return lines, nil
		case err != nil:
			return nil, fmt.Errorf("vertex %d is not valid GraphSON: %w", n, err)
		case item.Vertices != nil:
			lines = append(lines, item.Vertices...)
		case len(item.ID) == 0:
			return nil, fmt.Errorf("vertex %d has no id: is this a GraphSON adjacency list?", n)
		default:
			lines = append(lines, item.jsonVertex)
		}
	}
}

func (l *jsonVertex) vertex() (*Vertex, error) {
	id, err := fromGraphSON(l.ID)
	if err != nil {
		return nil, err
	}
	v := &Vertex{ID: id, Label: l.Label}
	for k, values := range l.Properties {
		for _, item := range values {
			p := Prop{Key: k}
			if p.Value, err = fromGraphSON(item.Value); err != nil {
				return nil, fmt.Errorf("property %s: %w", k, err)
			}
			if p.Meta, err = readProps(item.Properties); err != nil {
				return nil, fmt.Errorf("property %s: %w", k, err)
			}
			v.Props = append(v.Props, p)
		}
	}
	sortProps(v.Props)
	return v, nil
}

func (l *jsonVertex) edges(from any) ([]*Edge, error) {
	var out []*Edge
	for label, list := range l.OutE {
		for _, item := range list {
			e := &Edge{Label: label, Out: from}
			var err error
			if e.ID, err = fromGraphSON(item.ID); err != nil {
				return nil, err
			}
			if e.In, err = fromGraphSON(item.InV); err != nil {
				return nil, err
			}
			if e.Props, err = readProps(item.Properties); err != nil {
				return nil, err
			}
			out = append(out, e)
		}
	}
	return out, nil
}

func readProps(in map[string]json.RawMessage) ([]Prop, error) {
	var out []Prop
	for k, raw := range in {
		v, err := fromGraphSON(raw)
		if err != nil {
			return nil, fmt.Errorf("%s: %w", k, err)
		}
		out = append(out, Prop{Key: k, Value: v})
	}
	sortProps(out)
	return out, nil
}
