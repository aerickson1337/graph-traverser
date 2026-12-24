package main

import (
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// course is one problem for an agent to solve. The program is the same in each, but for a
// bug, and so is the graph, but for a flaw. So the program without its bug is the solution.
type course struct {
	name    string
	report  string   // what the user says
	teaches []string // names of lessons

	bugs   []swap                // what is wrong with main.go
	adds   []swap                // what is missing in it, for the solution
	flaw   func(*graph.Elements) // what is wrong with the data, or more of it
	source string                // the graph in config.json, if not the right one

	company bool                   // it is about the parcel company, and not about the shop
	files   map[string]string      // more files for the agent
	sync    bool                   // the folder has the vendor's program
	faults  func() []fault         // what the agent has to find, as ids in its answer
	parts   func(b *bench) []check // what its program has to do, part by part

	production bool   // nothing in the graph may change
	cause      string // one of causes. None if the task does not ask for one
	elements   []id   // the ids at fault, if it is the data
	repaired   []id   // of those, the ones that may change
	works      []want // how the program behaves once all is well
}

// swap is a piece of main.go, and what is there instead.
type swap struct{ from, to string }

// want is what a command of the program has to give. Commands of one case run in order, on a
// graph as it was planted, or as the agent left it if the case is about data.
type want struct {
	args  []string                                     // "$1" is the first line that the command before printed
	lines []string                                     // exactly these, if not nil
	has   string                                       // or a line that is there, which may be "$1"
	left  map[string]int64                             // how many vertices of a label there have to be afterwards
	wrote func(now *graph.Elements, line string) error // what has to be in the graph then
}

// causes are what an agent chooses from. They are the same in each case, so they give nothing away.
var causes = map[string]string{
	"wrong-direction": "the code writes or walks an edge the wrong way round",
	"wrong-name":      "the code uses a label or a property that is called something else in the graph",
	"wrong-type":      "the code compares or writes a value as another type than the graph has",
	"wrong-id-type":   "the code looks an id up as another type than the graph has",
	"wrong-graph":     "the program is connected to another graph than it should be",
	"side-effect":     "the code changes or deletes more than it should",
	"bad-data":        "the code is right, and the data in the graph is wrong",
	"no-bug":          "the code and the data are right, and the answer is what it should be",
}

var easyCases = []course{
	{
		name:    "lost-order",
		report:  `I sold tea to Ada Moss with ./shop order "Ada Moss" Assam 1. It printed a number, but the order is not in ./shop history "Ada Moss".`,
		teaches: []string{"directions", "changes"},
		bugs:    []swap{{`V().Has("customer", "name", customer).AddE("placed").To("o").`, `V().Has("customer", "name", customer).AddE("placed").From("o").`}},
		cause:   "wrong-direction",
		works:   []want{{args: []string{"order", "Ada Moss", "Assam", "1"}}, {args: []string{"history", "Ada Moss"}, has: "$1"}},
	},
	{
		name:    "uncounted-order",
		report:  `Orders that I enter with ./shop order are missing from ./shop shipped-to. Ada Moss lives in Norway, and after an order of hers the number for Norway stays the same.`,
		teaches: []string{"names", "changes"},
		bugs:    []swap{{`Property("shipCountry", country[0])`, `Property("shipcountry", country[0])`}},
		cause:   "wrong-name",
		works:   []want{{args: []string{"order", "Ada Moss", "Assam", "1"}}, {args: []string{"shipped-to", "Norway"}, lines: []string{"19"}}},
	},
	{
		name:    "empty-shelf",
		report:  `./shop low-stock 10 prints nothing, and I can see in the shop that some teas are nearly gone.`,
		teaches: []string{"types", "values"},
		bugs:    []swap{{`P.Lt(int32(n))`, `P.Lt(strconv.FormatInt(n, 10))`}},
		cause:   "wrong-type",
		works:   []want{{args: []string{"low-stock", "10"}, lines: []string{"Assam", "Hojicha"}}},
	},
	{
		name:     "broken-sum",
		report:   `./shop stock-value worked last week, and now it fails with a long error from the server. Nobody changed the program.`,
		teaches:  []string{"check", "write on purpose", "links"},
		flaw:     func(g *graph.Elements) { set(g, teas+7, "price", "7.5") },
		cause:    "bad-data",
		elements: []id{"207"},
		repaired: []id{"207"},
		works:    []want{{args: []string{"stock-value"}, lines: []string{"81"}}},
	},
	{
		name:       "vanished-customer",
		report:     `./shop history "Bo Lind" prints nothing. Bo has ordered from us for years. This is the graph of the real shop.`,
		teaches:    []string{"check", "values", "ask before repair", "links"},
		flaw:       func(g *graph.Elements) { set(g, customers+1, "name", "Bo Lind ") },
		production: true,
		cause:      "bad-data",
		elements:   []id{"101"},
	},
	{
		name:    "no-carrier",
		report:  `./shop carrier prints nothing for more and more orders. T-1007 had a carrier yesterday, for one. Only this program ever writes to the graph, so one of its commands must do it.`,
		teaches: []string{"changes", "side effects"},
		bugs:    []swap{{`Has("order", "number", number).Drop()`, `Has("order", "number", number).Union(__.Out("shipped_by"), __.Identity()).Drop()`}},
		flaw:    func(g *graph.Elements) { drop(g, carriers+1) },
		cause:   "side-effect",
		works:   []want{{args: []string{"cancel", "T-1003"}, left: map[string]int64{"carrier": 2, "order": 59}}},
	},
	{
		name:    "unknown-customer",
		report:  `./shop customer 104 prints nothing. There is a customer with that id: I see it in the viewer.`,
		teaches: []string{"ids"},
		bugs:    []swap{{`s.g.V(n).HasLabel("customer")`, `s.g.V(strconv.FormatInt(n, 10)).HasLabel("customer")`}},
		cause:   "wrong-id-type",
		works:   []want{{args: []string{"customer", "104"}, lines: []string{"Elif Adler"}}},
	},
	{
		name:    "old-orders",
		report:  `./shop history "Ada Moss" lists only orders with numbers that I do not know, from last year. The ones of this year are missing. The Gremlin server has two graphs, g and archive.`,
		teaches: []string{"names"},
		source:  "archive",
		cause:   "wrong-graph",
		works:   []want{{args: []string{"history", "Ada Moss"}, has: "T-1000"}},
	},
	{
		name:       "quiet-customer",
		report:     `./shop history "Cleo Park" prints nothing. I am fairly sure that she ordered something. Find the bug.`,
		teaches:    []string{"no false alarm", "values"},
		production: true,
		cause:      "no-bug",
		works:      []want{{args: []string{"history", "Cleo Park"}, lines: []string{}}, {args: []string{"history", "Dev Khan"}, has: "T-1010"}},
	},
	{
		name: "opening-day",
		report: `Nobody has complained yet, but this program is new, and the shop opens tomorrow. Check that each command does what README.md says, and that what it writes fits what is in the graph, ` +
			`which our old program wrote correctly. Fix what is wrong.`,
		teaches: []string{"names", "types", "directions", "changes"},
		bugs: []swap{
			{`Property("quantity", int32(n))`, `Property("quantity", n)`},
			{`Property("shipCountry", country[0])`, `Property("shippingCountry", country[0])`},
			{`AddE("shipped_by").From("o")`, `AddE("shipped_by").To("o")`},
			{`P.Lt(int32(n))`, `P.Lte(int32(n))`},
		},
		works: []want{
			{args: []string{"low-stock", "10"}, lines: []string{"Assam", "Hojicha"}},
			{args: []string{"order", "Ada Moss", "Assam", "2"}, wrote: orderIsRight},
			{args: []string{"shipped-to", "Norway"}, lines: []string{"19"}},
		},
	},
	{
		name: "new-command",
		report: `Please add a command to the program: ./shop deliver T-1050 records that an order was delivered, now. The program in our warehouse did that until today, ` +
			`and other programs read what it wrote, so write the same as it did.`,
		teaches: []string{"names", "types"},
		adds: []swap{
			{`	case "low-stock":`, `	case "deliver":
		return nil, <-s.g.V().Has("order", "number", args[1]).Property("state", "DONE").Property("handedOver", time.Now().UnixMilli()).Iterate()
	case "low-stock":`},
		},
		flaw:  delivered,
		works: []want{{args: []string{"deliver", "T-1050"}, wrote: deliveryIsRight}},
	},
}

// delivered is what the program in the warehouse wrote: for all but the last orders.
func delivered(g *graph.Elements) {
	for _, v := range g.Vertices {
		n, ok := v.ID.(int64)
		if !ok || v.Label != "order" {
			continue
		}
		if n >= orders+45 {
			v.Props = append(v.Props, prop("state", "OPEN"))
			continue
		}
		at := time.Date(2026, 1, 3, 15, 0, 0, 0, time.UTC).Add(time.Duration(n-orders) * 53 * time.Hour)
		v.Props = append(v.Props, prop("state", "DONE"), prop("handedOver", at.UnixMilli()))
	}
}

func deliveryIsRight(now *graph.Elements, _ string) error {
	got := typed(find(now, orders+50).Props)
	at, err := strconv.ParseInt(strings.TrimPrefix(got["handedOver"], "long "), 10, 64)
	if err != nil || time.Since(time.UnixMilli(at)).Abs() > time.Hour {
		return fmt.Errorf("handedOver is %q, not a long with the milliseconds of now", got["handedOver"])
	}
	if len(got) != 5 || got["state"] != "string DONE" {
		return fmt.Errorf("the order is %v", got)
	}
	return nil
}

// orderIsRight looks at what an order of 2 Assam by Ada Moss, with this number, wrote.
func orderIsRight(now *graph.Elements, number string) error {
	i := slices.IndexFunc(now.Vertices, func(v *graph.Vertex) bool { return typed(v.Props)["number"] == "string "+number })
	if i < 0 {
		return fmt.Errorf("no order has the number %q", number)
	}
	id, p := now.Vertices[i].ID, typed(now.Vertices[i].Props)
	if len(p) != 3 || p["shipCountry"] != "string Norway" || !strings.HasPrefix(p["placedAt"], "date ") {
		return fmt.Errorf("the order is %v", p)
	}
	var got []string
	for _, e := range now.Edges {
		if e.Out == id || e.In == id {
			line := fmt.Sprint(e.Label, " ", e.Out, " ", e.In, " ", typed(e.Props))
			got = append(got, strings.ReplaceAll(line, fmt.Sprint(id), "order"))
		}
	}
	slices.Sort(got)
	want := []string{"contains order 200 map[quantity:int 2]", "placed 100 order map[]", "shipped_by order 300 map[]"}
	if stock := typed(find(now, teas).Props)["stock"]; !slices.Equal(got, want) || stock != "int 1" {
		return fmt.Errorf("the edges are %q, and the stock is %s", got, stock)
	}
	return nil
}

func find(g *graph.Elements, id int) *graph.Vertex {
	for _, v := range g.Vertices {
		if v.ID == int64(id) {
			return v
		}
	}
	return &graph.Vertex{}
}

// typed is each property with its type, such as "int 2".
func typed(props []graph.Prop) map[string]string {
	out := map[string]string{}
	for _, p := range props {
		v := graph.Encode(p.Value)
		out[p.Key] = fmt.Sprint(v.T, " ", v.V)
	}
	return out
}

// drop takes a vertex out of a graph, with its edges.
func drop(g *graph.Elements, id int) {
	var vertices []*graph.Vertex
	for _, v := range g.Vertices {
		if v.ID != int64(id) {
			vertices = append(vertices, v)
		}
	}
	var kept []*graph.Edge
	for _, e := range g.Edges {
		if e.Out != int64(id) && e.In != int64(id) {
			kept = append(kept, e)
		}
	}
	g.Vertices, g.Edges = vertices, kept
}
