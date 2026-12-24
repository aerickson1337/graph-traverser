package graph

import (
	"bytes"
	"reflect"
	"strings"
	"testing"
)

func TestSchemaFile(t *testing.T) {
	in := NewSchema([]*LabelInfo{Describe("person", 2, [][]Prop{{{Key: "age", Value: int32(1)}}, {{Key: "age", Value: "x"}}})},
		[]*LabelInfo{Describe("knows", 1, [][]Prop{{}})}, []Connection{{"person", "knows", "person", 1}})
	var b bytes.Buffer
	if err := WriteSchema(&b, in); err != nil {
		t.Fatal(err)
	}
	if out, err := ReadSchema(&b); err != nil || !reflect.DeepEqual(in, out) {
		t.Errorf("got %+v, %v", out, err)
	}
}

func TestReadSchemaTakesTypesInCapitals(t *testing.T) {
	s, err := ReadSchema(strings.NewReader(`{"format":"graph-traverser/schema","version":1,"vertices":[{"label":"a","props":[{"key":"k","types":{"UUID":2,"uuid":1,"BigDecimal":1}}]}]}`))
	if err != nil || !reflect.DeepEqual(s.Vertices[0].Props[0].Types, map[string]int{"uuid": 3, "bigdecimal": 1}) {
		t.Errorf("got %+v, %v", s, err)
	}
}

func TestReadSchemaRejects(t *testing.T) {
	file := func(rest string) string { return `{"format":"graph-traverser/schema","version":1,` + rest + `}` }
	for what, in := range map[string]string{
		"text": "hello", "another format": `{"format":"x","version":1}`, "a later version": `{"format":"graph-traverser/schema","version":2}`,
		"nothing in it":        file(`"vertices":[]`),
		"a typing mistake":     file(`"vertices":[{"label":"a","cuont":3}]`),
		"a label without name": file(`"vertices":[{"count":1}]`),
		"a label twice":        file(`"vertices":[{"label":"a"},{"label":"a"}]`),
		"an unknown type":      file(`"vertices":[{"label":"a","props":[{"key":"k","types":{"text":1}}]}]`),
		"too many UUIDs":       file(`"vertices":[{"label":"a","props":[{"key":"k","types":{"string":2},"uuids":3}]}]`),
		"no type":              file(`"vertices":[{"label":"a","props":[{"key":"k"}]}]`),
		"a loose connection":   file(`"vertices":[{"label":"a"}],"edges":[{"label":"e"}],"connections":[{"from":"a","edge":"e","to":"b"}]`),
		"null":                 file(`"vertices":[null]`),
	} {
		if _, err := ReadSchema(strings.NewReader(in)); err == nil {
			t.Errorf("%s was accepted", what)
		}
	}
}
