package sample

import (
	"bytes"
	"encoding/json"
	"strings"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/aerickson1337/graph-traverser/internal/graph"
	"github.com/aerickson1337/graph-traverser/internal/graphson"
)

const shop = `{"format":"graph-traverser/schema","version":1,
	"vertices":[
		{"label":"customer","count":90,"seen":90,"props":[{"key":"name","on":90,"types":{"string":90}},{"key":"email","on":45,"types":{"string":45}},
			{"key":"age","on":90,"types":{"int":60,"string":30}},{"key":"tag","on":90,"multi":true,"types":{"string":90}}]},
		{"label":"order","count":300,"seen":300,"props":[{"key":"total","on":300,"types":{"bigdecimal":300}},{"key":"placed","on":300,"types":{"date":300}},{"key":"unit","on":300,"types":{"other":300}}]},
		{"label":"shop"}],
	"edges":[{"label":"placed","props":[{"key":"via","types":{"string":1}}]},{"label":"at"}],
	"connections":[{"from":"customer","edge":"placed","to":"order","count":300},{"from":"order","edge":"at","to":"shop","count":300}]}`

func schema(t *testing.T) *graph.Schema {
	t.Helper()
	s, err := graph.ReadSchema(strings.NewReader(shop))
	if err != nil {
		t.Fatal(err)
	}
	return s
}

func generate(t *testing.T, s *graph.Schema, opt Options) *graph.Elements {
	t.Helper()
	opt.Now = time.UnixMilli(1_700_000_000_000)
	out, err := Generate(s, opt)
	if err != nil {
		t.Fatal(err)
	}
	return out
}

func seenProps(out *graph.Elements) [][]graph.Prop {
	var all [][]graph.Prop
	for _, v := range out.Vertices {
		all = append(all, v.Props)
	}
	return all
}

func TestGenerateFitsTheSchema(t *testing.T) {
	out := generate(t, schema(t), Options{Vertices: 391, Seed: 1, Mark: true})
	if len(out.Vertices) != 391 || len(out.Edges) < 590 || len(out.Edges) > 610 {
		t.Fatalf("made %d vertices and %d edges", len(out.Vertices), len(out.Edges))
	}
	labels, by := map[any]string{}, map[string][][]graph.Prop{}
	for _, v := range out.Vertices {
		labels[v.ID] = v.Label
		by[v.Label] = append(by[v.Label], v.Props)
	}
	if len(by["shop"]) != 1 || len(by["customer"]) != 90 {
		t.Errorf("%d shops and %d customers", len(by["shop"]), len(by["customer"]))
	}
	for _, e := range out.Edges {
		if got := labels[e.Out] + " " + e.Label + " " + labels[e.In]; got != "customer placed order" && got != "order at shop" {
			t.Fatalf("a connection that is not in the schema: %s", got)
		}
	}
	info := map[string]*graph.PropInfo{}
	for _, p := range graph.Describe("customer", 90, by["customer"]).Props {
		info[p.Key] = p
	}
	if n := info["email"].On; n < 25 || n > 65 {
		t.Errorf("half should have an email, and %d of 90 do", n)
	}
	if info["age"].Types["int"] < info["age"].Types["string"] || info["age"].Types["string"] == 0 {
		t.Errorf("the mix of types is lost: %v", info["age"].Types)
	}
	if !info["tag"].Multi || info["name"].On != 90 || info[MarkKey].Types["bool"] != 90 {
		t.Errorf("got %+v", info)
	}
	for _, p := range graph.Describe("order", 0, by["order"]).Props {
		if p.Key == "unit" {
			t.Error("made a value of a type that cannot be written")
		}
	}
}

func TestGenerateIsRepeatable(t *testing.T) {
	text := func(seed uint64) string {
		var b bytes.Buffer
		if err := graphson.Write(&b, generate(t, schema(t), Options{Vertices: 40, Seed: seed})); err != nil {
			t.Fatal(err)
		}
		return b.String()
	}
	if first, second := text(7), text(7); first != second {
		t.Error("the same seed gave other data")
	}
	if text(7) == text(8) {
		t.Error("another seed gave the same data")
	}
}

func TestEveryTypeCanBeMade(t *testing.T) {
	types := []string{"string", "bool", "date", "uuid", "bytes", "list", "set", "map", "byte", "short", "int", "long", "float", "double", "bigint", "bigdecimal"}
	var props []*graph.PropInfo
	for _, name := range types {
		props = append(props, &graph.PropInfo{Key: name + "Price", Types: map[string]int{name: 1}})
	}
	out := generate(t, &graph.Schema{Vertices: []*graph.LabelInfo{{Label: "x", Props: props}}}, Options{Vertices: 50})
	for _, all := range seenProps(out) {
		if len(all) != len(types) {
			t.Fatalf("made %d of %d", len(all), len(types))
		}
		for _, p := range all {
			v := graph.Encode(p.Value)
			if v.T+"Price" != p.Key {
				t.Errorf("%s became %s", p.Key, v.T)
			}
			raw, err := json.Marshal(v)
			if err != nil {
				t.Fatal(err)
			}
			if _, err := graph.Decode(raw); err != nil {
				t.Errorf("%s cannot be read: %v", p.Key, err)
			}
		}
	}
}

func TestHasWord(t *testing.T) {
	for name, want := range map[string]bool{"age": true, "Age": true, "userAge": true, "user_age": true, "ages": true, "storage": false, "page": false} {
		if hasWord(name, "age") != want {
			t.Errorf("%s: got %v", name, !want)
		}
	}
	if !hasWord("firstName", "firstname") || !hasWord("first_name", "firstname") {
		t.Error("words written apart are not recognized")
	}
}

func TestLimits(t *testing.T) {
	for _, n := range []int{-1, 0, 2, MaxElements + 1, MaxElements} { // the last would need too many edges
		if _, err := Generate(schema(t), Options{Vertices: n}); err == nil {
			t.Errorf("%d vertices were made", n)
		}
	}
}

// Many graphs have no type for a UUID, and hold it as text.
func TestTextThatHoldsUUIDs(t *testing.T) {
	seen := [][]graph.Prop{}
	for i := range 10 {
		mixed := "none"
		if i < 5 {
			mixed = "6ba7b810-9dad-11d1-80b4-00c04fd430c8"
		}
		seen = append(seen, []graph.Prop{{Key: "userId", Value: "6ba7b810-9dad-11d1-80b4-00c04fd430c8"}, {Key: "ref", Value: mixed}, {Key: "city", Value: "Oslo"}})
	}
	out := generate(t, &graph.Schema{Vertices: []*graph.LabelInfo{graph.Describe("user", 10, seen)}}, Options{Vertices: 200})
	uuids := map[string]int{}
	for _, v := range out.Vertices {
		for _, p := range v.Props {
			s, _ := p.Value.(string)
			if uuid.Validate(s) == nil {
				uuids[p.Key]++
			}
		}
	}
	if uuids["userId"] != 200 || uuids["ref"] < 60 || uuids["ref"] > 140 || uuids["city"] != 0 {
		t.Errorf("got %v UUIDs of 200", uuids)
	}
}
