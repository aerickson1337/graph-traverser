package main

import (
	"fmt"
	"math/rand/v2"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// The ids of the shop's vertices start here, by label.
const (
	customers = 100
	teas      = 200
	carriers  = 300
	orders    = 1000
	edges     = 5000
)

var (
	customerNames = []string{"Ada Moss", "Bo Lind", "Cleo Park", "Dev Khan", "Elif Adler", "Finn Hale", "Grace Ito", "Hugo Costa", "Ines Silva", "Jonas Voss", "Kofi Brook", "Lena Fox"}
	countries     = []string{"Norway", "Peru", "Japan", "Ghana"}
	teaNames      = []string{"Assam", "Bancha", "Ceylon", "Darjeeling", "Earl Grey", "Genmaicha", "Hojicha", "Keemun", "Lapsang", "Matcha", "Oolong", "Sencha"}
)

const cleo = 2 // the customer who never ordered

func prop(key string, value any) graph.Prop { return graph.Prop{Key: key, Value: value} }

// seed is the shop's graph as it should be, the same each time. Its orders are of a year,
// and count from first.
func seed(year, first, count int) *graph.Elements {
	rnd := rand.New(rand.NewPCG(7, uint64(year))) //nolint:gosec // the same each time, which is the point
	g := &graph.Elements{}
	add := func(id int, label string, props ...graph.Prop) {
		g.Vertices = append(g.Vertices, &graph.Vertex{ID: int64(id), Label: label, Props: props})
	}
	link := func(from int, label string, to int, props ...graph.Prop) {
		g.Edges = append(g.Edges, &graph.Edge{ID: int64(edges + len(g.Edges)), Label: label, Out: int64(from), In: int64(to), Props: props})
	}
	for i, name := range customerNames {
		add(customers+i, "customer", prop("name", name), prop("country", countries[i%len(countries)]))
	}
	for i, name := range teaNames {
		add(teas+i, "tea", prop("name", name), prop("price", 4+float64(i)/2), prop("stock", int32(3+7*i%40)))
	}
	for i, name := range []string{"Swift", "Heron", "Tern"} {
		add(carriers+i, "carrier", prop("name", name))
	}
	for i := range count {
		who := rnd.IntN(len(customerNames) - 1)
		if who >= cleo {
			who++
		}
		at := time.Date(year, 1, 1, 9, 0, 0, 0, time.UTC).Add(time.Duration(i) * 53 * time.Hour)
		add(first+i, "order", prop("number", fmt.Sprintf("T-%d", first+i)), prop("placedAt", at), prop("shipCountry", countries[who%len(countries)]))
		link(customers+who, "placed", first+i)
		link(first+i, "shipped_by", carriers+i%3)
		link(first+i, "contains", teas+rnd.IntN(len(teaNames)), prop("quantity", int32(1+rnd.IntN(5)))) //nolint:gosec // small
	}
	return g
}

// set changes a property of a vertex, as a flaw in the data.
func set(g *graph.Elements, id int, key string, value any) {
	for _, v := range g.Vertices {
		for i := range v.Props {
			if v.ID == int64(id) && v.Props[i].Key == key {
				v.Props[i].Value = value
			}
		}
	}
}
