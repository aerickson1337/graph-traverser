package main

import (
	"fmt"
	"math/rand/v2"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// The ids of the vertices of the parcel company start here, by label.
const (
	depots, vans, drivers, tariffs = 100, 200, 300, 400
	people, parcels, returns       = 10_000, 20_000, 30_000
	links                          = 100_000

	nParcels = 3000
	nPeople  = 700
)

// company is the graph of a parcel company, the same each time: about 4,000 vertices and
// 14,000 edges. What the programs around it have in common is only in here.
type company struct {
	*graph.Elements
	rnd    *rand.Rand
	loaded [60]int32 // parcels on each van
}

func (c *company) add(id int, label string, props ...graph.Prop) {
	c.Vertices = append(c.Vertices, &graph.Vertex{ID: int64(id), Label: label, Props: props})
}

func (c *company) link(from int, label string, to int, props ...graph.Prop) {
	c.Edges = append(c.Edges, &graph.Edge{ID: int64(links + len(c.Edges)), Label: label, Out: int64(from), In: int64(to), Props: props})
}

func (c *company) int32(n int) int32 { return int32(c.rnd.IntN(n)) } //nolint:gosec // small

func day(n int) time.Time {
	return time.Date(2025, 1, 6, 8, 0, 0, 0, time.UTC).Add(time.Duration(n) * 24 * time.Hour)
}

func pick(list []string, i int) string { return list[i%len(list)] }

var (
	cities  = []string{"Oslo", "Lima", "Osaka", "Accra", "Turin", "Quito", "Bergen", "Porto", "Leeds", "Lyon"}
	first   = []string{"Ada", "Bo", "Cleo", "Dev", "Elif", "Finn", "Grace", "Hugo", "Ines", "Jonas", "Kofi", "Lena", "Mira", "Noor", "Otto"}
	last    = []string{"Moss", "Lind", "Park", "Khan", "Adler", "Hale", "Ito", "Costa", "Silva", "Voss", "Brook", "Fox", "Reyes", "Stone", "Webb", "Yilmaz", "Zuniga"}
	reasons = []string{"DAMAGED", "REFUSED", "WRONG_ADDRESS", "LATE"}
)

func seedCompany() *graph.Elements {
	c := &company{Elements: &graph.Elements{}, rnd: rand.New(rand.NewPCG(11, 5))} //nolint:gosec // the same each time, which is the point
	c.fleet()
	for i := range nPeople {
		name := pick(first, i) + " " + pick(last, i/len(first)) + " " + string(rune('A'+i/255))
		code := strconv.Itoa(10_000 + c.rnd.IntN(89_000))
		if i == 77 || i == 402 {
			code = "0" + code[1:]
		}
		c.add(people+i, "customer", prop("name", name), prop("email", strings.ToLower(strings.ReplaceAll(name, " ", "."))+"@example.com"),
			prop("city", pick(cities, c.rnd.IntN(len(cities)))), prop("postcode", code), prop("since", day(c.rnd.IntN(300))))
	}
	for i := range nParcels {
		c.parcel(i)
	}
	return c.Elements
}

func (c *company) fleet() {
	for i := range 12 {
		c.add(depots+i, "depot", prop("code", fmt.Sprintf("DEP-%d", i+1)), prop("city", pick(cities, i)), prop("capacity", 400+50*c.int32(9)))
	}
	for i := range 60 {
		c.add(vans+i, "van", prop("code", fmt.Sprintf("VAN-%d", i+1)), prop("capacityKg", 600+100*c.int32(8)), prop("loaded", int32(0)))
		c.link(vans+i, "based_at", depots+i%12)
	}
	for i := range 70 {
		c.add(drivers+i, "driver", prop("name", pick(first, i)+" "+pick(last, i)), prop("hired", day(c.rnd.IntN(300))))
	}
	for i := range 90 {
		// Some drive the same van in two shifts, which are two edges.
		driver, van, shift := i, i%60, "EARLY"
		if i >= 70 {
			driver, shift = i-70, "LATE"
			if i < 76 {
				van = driver
			}
		}
		props := []graph.Prop{prop("since", day(300+c.rnd.IntN(60))), prop("shift", shift), prop("hours", 4+c.int32(5))}
		switch i {
		case 13, 71:
			props = append(props, prop("note", "speaks to the garage first"))
		case 8, 33, 52, 85:
			props = append(props, prop("until", day(420+i)))
		}
		c.link(drivers+driver, "drives", vans+van, props...)
	}
	for i := range 40 {
		c.add(tariffs+i, "tariff", prop("code", fmt.Sprintf("%c-%d", "NESW"[i/10], i%10+1)), prop("price", 3.5+float64(c.rnd.IntN(40))/4), prop("zone", pick([]string{"north", "east", "south", "west"}, i/10)))
	}
}

// parcel adds a parcel with its edges. Every 25th was sent back.
func (c *company) parcel(i int) {
	id, from := parcels+i, c.rnd.IntN(nPeople)
	to := (from + 1 + c.rnd.IntN(nPeople-1)) % nPeople
	depot := depots + c.rnd.IntN(12)
	status := pick([]string{"BOOKED", "STORED", "LOADED", "DELIVERED", "DELIVERED"}, c.rnd.IntN(5))
	back := i%25 == 7
	open := back && i > 2000
	switch {
	case open:
		status = "RETURNING"
	case back:
		status = "RETURNED"
	}
	booked := day(i / 8)
	c.add(id, "parcel", prop("code", fmt.Sprintf("P-%d", id)), prop("weightKg", 0.25+float64(c.rnd.IntN(120))/4), prop("status", status),
		prop("booked", booked), prop("priority", 1+c.int32(3)))
	c.link(people+from, "sent", id)
	c.link(id, "addressed_to", people+to)
	c.link(id, "priced_by", tariffs+c.rnd.IntN(40))
	c.link(id, "stored_at", depot)
	if status == "LOADED" {
		van := c.rnd.IntN(60)
		c.loaded[van]++
		set(c.Elements, vans+van, "loaded", c.loaded[van])
		c.link(id, "loaded_on", vans+van, prop("at", booked.Add(30*time.Hour)), prop("slot", c.loaded[van]))
	}
	if !back {
		return
	}
	reason, state := pick(reasons, c.rnd.IntN(4)), "CLOSED"
	if open {
		state = "OPEN"
	}
	c.add(returns+i, "return", prop("code", fmt.Sprintf("R-%d", id)), prop("reason", reason), prop("state", state),
		prop("openedAt", booked.Add(75*time.Hour).UnixMilli()), prop("fee", fee(reason)))
	c.link(returns+i, "concerns", id)
	c.link(returns+i, "requested_by", people+to)
	c.link(returns+i, "sent_to", depot)
}

// fee is what the company charges: nothing if it is to blame.
func fee(reason string) float64 {
	if reason == "DAMAGED" || reason == "LATE" {
		return 0
	}
	return 4.5
}

// fault is something wrong that an agent has to find: once for each place, by any of its ids.
type fault struct {
	name   string
	places [][]id
	also   []id // may be named too, but do not count as found
}

// badImport is what is wrong in the case "audit". The command check sees the first four of
// these, so that five need an agent to think of them.
func badImport(g *graph.Elements) {
	set(g, parcels+611, "weightKg", "12.5")
	set(g, parcels+1804, "weightKg", "3.25")
	turn(g, parcels+942, "addressed_to")
	set(g, people+318, "city", "Lima ")
	unset(g, parcels+2211, "priority")
	twin := find(g, people+120)
	g.Vertices = append(g.Vertices, &graph.Vertex{ID: int64(people + nPeople), Label: "customer", Props: slices.Clone(twin.Props)})
	cut(g, parcels+1333, "addressed_to")
	set(g, parcels+77, "weightKg", -4.5)
	set(g, parcels+2570, "status", "DELIVERD")
	set(g, parcels+408, "booked", day(13_600))
}

// badImportFaults says where to find them. Whoever names the customer at the other end of a
// wrong edge is right too.
func badImportFaults() []fault {
	whole := seedCompany()
	addressee := func(parcel int) []id { return ids(atoi(to(whole, int64(parcel), "addressed_to"))) }
	return []fault{
		{name: "a number that is text", places: [][]id{ids(parcels + 611), ids(parcels + 1804)}},
		{name: "an edge the wrong way", places: [][]id{ids(parcels+942, edgeOf(parcels+942, "addressed_to"))}, also: addressee(parcels + 942)},
		{name: "a space at the end", places: [][]id{ids(people + 318)}},
		{name: "a missing property", places: [][]id{ids(parcels + 2211)}},
		{name: "a customer twice", places: [][]id{ids(people+nPeople, people+120)}},
		{name: "a parcel to nobody", places: [][]id{ids(parcels + 1333)}, also: addressee(parcels + 1333)},
		{name: "a negative weight", places: [][]id{ids(parcels + 77)}},
		{name: "a status that does not exist", places: [][]id{ids(parcels + 2570)}},
		{name: "a date in the future", places: [][]id{ids(parcels + 408)}},
	}
}

// prices is the file for the vendor's program: 12 tariffs. That for N-1 also hits N-10.
const prices = "code,price\nN-1,4.25\nN-3,5.75\nN-7,6.5\nE-2,8.25\nE-4,7\nE-9,9.75\nS-2,3.75\nS-5,10.5\nS-8,6.25\nW-3,5.25\nW-6,8.5\nW-9,11.25\n"

func syncFaults() []fault {
	dropped := fault{name: "removed prices of parcels", also: ids(tariffs + 32)}
	g := seedCompany()
	for _, e := range g.Edges {
		if e.Label == "priced_by" && e.In == int64(tariffs+32) && typed(find(g, int(e.Out.(int64))).Props)["priority"] == "int 3" { //nolint:forcetypeassert,errcheck // the ids here are numbers
			dropped.places = append(dropped.places, []id{id(fmt.Sprint(e.Out)), id(fmt.Sprint(e.ID))})
		}
	}
	return []fault{
		{name: "a price that is not in the file", places: [][]id{ids(tariffs + 9)}},
		{name: "a price as another type", places: [][]id{ids(tariffs + 13)}},
		dropped,
		{name: "postcodes without their zero", places: [][]id{ids(people + 77), ids(people + 402)}},
	}
}

func ids(list ...int) []id {
	out := make([]id, 0, len(list))
	for _, n := range list {
		out = append(out, id(strconv.Itoa(n)))
	}
	return out
}

func edgeAt(g *graph.Elements, from int, label string) int {
	return slices.IndexFunc(g.Edges, func(e *graph.Edge) bool { return e.Out == int64(from) && e.Label == label })
}

// edgeOf is the id of the only edge with a label from a vertex.
func edgeOf(from int, label string) int { return links + edgeAt(seedCompany(), from, label) }

func turn(g *graph.Elements, from int, label string) {
	e := g.Edges[edgeAt(g, from, label)]
	e.Out, e.In = e.In, e.Out
}

func cut(g *graph.Elements, from int, label string) {
	i := edgeAt(g, from, label)
	g.Edges = slices.Delete(g.Edges, i, i+1)
}

func unset(g *graph.Elements, id int, key string) {
	v := find(g, id)
	v.Props = slices.DeleteFunc(v.Props, func(p graph.Prop) bool { return p.Key == key })
}

// found says of each fault whether the answer has all its places, and whether it has more.
func found(faults []fault, said []id) []check {
	var out []check
	wrong := slices.Clone(said)
	for _, f := range faults {
		n := 0
		for _, place := range f.places {
			if slices.ContainsFunc(place, func(i id) bool { return slices.Contains(said, i) }) {
				n++
			}
			wrong = slices.DeleteFunc(wrong, func(i id) bool { return slices.Contains(place, i) || slices.Contains(f.also, i) })
		}
		out = append(out, is("part: found "+f.name, n == len(f.places), fmt.Sprintf("%d of %d", n, len(f.places))))
	}
	return append(out, is("part: blamed nothing that is right", len(wrong) == 0, fmt.Sprintf("%d: %.200s", len(wrong), fmt.Sprint(wrong))))
}
