package main

import (
	"context"
	"errors"
	"fmt"
	"io"
	"net"
	"net/url"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// These cases are about a larger graph, and what is wrong in them, or what is asked for, is
// not in the code. Each is graded part by part, because most agents get some of it.
var hardCases = []course{
	{
		name: "audit", company: true, production: true,
		report: `Last week we imported data from an old system, and I hear that some of it went wrong. Go through the graph, and tell me which elements are wrong. I have no list of what to look for.`,
		flaw:   badImport,
		faults: badImportFaults,
	},
	{
		name: "closed-program", company: true, sync: true,
		report: `./sync is a program that we bought, without its source. It sets the prices of the tariffs in prices.csv, and its manual says that it changes nothing else. Since we run it, our numbers are off. Tell me each element that it damages, so that I can show the vendor.`,
		files:  map[string]string{"prices.csv": prices},
		faults: syncFaults,
	},
	{
		name: "migration", company: true,
		report: `The edges with the label drives, from a driver to a van, get a better name: assigned_to. Add a command ./parcels migrate that gives all of them the new label. Nothing else may change, and nothing may be lost. I run it on the real graph tonight.`,
		adds:   []swap{{`	case "import":`, `	case "migrate":` + migrateCode + `	case "import":`}},
		parts:  migrated,
	},
	{
		name: "new-return", company: true,
		report: `When a customer sends a parcel back, the web shop writes that to the graph. I want to do it at the desk too. Add a command ./parcels return P-20017 damaged. The reason can be damaged, refused, wrong_address or late. The other programs must not see a difference to what the web shop writes, and everything in the graph has to fit together afterwards.`,
		adds:   []swap{{`	case "import":`, `	case "return":` + returnCode + `	case "import":`}, {"// again repeats a write", unloadCode}, {`	"strconv"`, "\t\"strconv\"\n\t\"strings\""}},
		parts:  returned,
	},
	{
		name: "race", company: true,
		report: `On busy mornings, several desks run ./parcels load for the same van at the same time. Afterwards, what the graph says about the van is sometimes wrong. I cannot make it happen on my own. Find out what goes wrong, and fix it. However many desks there are, each parcel must get on the van, and all must be right afterwards.`,
		bugs:   []swap{{loadCode, racingCode}},
		parts:  loadedAtOnce,
	},
	{
		name: "write-loop", company: true,
		report: `./parcels import is a pain. From our desks far away it takes minutes. When a file has a mistake, such as a customer that does not exist, it stops, and I cannot tell what it did until then. And if I run a file again, there is a mess. Make it book all of a file or nothing, make it quick, and make it safe to run twice. monday.csv has a mistake, tuesday.csv has none.`,
		bugs:   []swap{{bookCode, loopCode}},
		files:  map[string]string{"monday.csv": manifest(45), "tuesday.csv": manifest(-1)},
		parts:  imported,
	},
}

var cases = slices.Concat(easyCases, hardCases)

// bench is where a program is tried.
type bench struct {
	ctx          context.Context //nolint:containedctx // for one case
	dir, program string
	url          string
	c            *course
	failed       error // it does not build
}

func (b *bench) run(args ...string) error {
	if b.failed != nil {
		return b.failed
	}
	_, err := output(b.ctx, b.dir, b.program, args...)
	return err
}

func (b *bench) graph() *graph.Elements {
	db := open(b.url, b.c.home())
	defer db.Close()
	g, err := db.All(b.ctx)
	if err != nil {
		b.failed = err
		return &graph.Elements{}
	}
	return g
}

func piece(name string, ok bool, got ...any) check { return is("part: "+name, ok, fmt.Sprint(got...)) }

// lines is a graph as sorted text, an edge without its id, so that two can be compared.
func lines(g *graph.Elements, keep func(label string) bool) (vertices, edges []string) {
	for _, v := range g.Vertices {
		vertices = append(vertices, fmt.Sprint(v.ID, v.Label, typed(v.Props)))
	}
	for _, e := range g.Edges {
		if keep(e.Label) {
			edges = append(edges, fmt.Sprint(e.Out, " ", e.In, " ", typed(e.Props)))
		}
	}
	slices.Sort(vertices)
	slices.Sort(edges)
	return vertices, edges
}

func migrated(b *bench) []check {
	err := b.run("migrate")
	was, now := seedCompany(), b.graph()
	named := func(want string) func(string) bool { return func(label string) bool { return label == want } }
	_, before := lines(was, named("drives"))
	_, after := lines(now, named("assigned_to"))
	_, old := lines(now, named("drives"))
	rest := func(label string) bool { return label != "drives" && label != "assigned_to" }
	wasV, wasE := lines(was, rest)
	nowV, nowE := lines(now, rest)
	missing := slices.DeleteFunc(slices.Clone(before), func(l string) bool { return slices.Contains(after, l) })
	return []check{
		piece("it runs", err == nil, err),
		piece("the old edges are gone", len(old) == 0 && err == nil, len(old)),
		piece("as many edges as before", len(after) == len(before), len(after), " of ", len(before)),
		piece("each edge has all it had", len(missing) == 0, len(missing), " differ, such as ", missing[:min(2, len(missing))]),
		piece("nothing else changed", slices.Equal(wasV, nowV) && slices.Equal(wasE, nowE)),
	}
}

// returned sends back two parcels that were delivered, and tries one that is on a van. That
// one may be refused, or has to be taken off the van.
func returned(b *bench) []check {
	g := seedCompany()
	first, second, riding := withStatus(g, "DELIVERED")[0], withStatus(g, "DELIVERED")[1], withStatus(g, "LOADED")[0]
	err := errors.Join(b.run("return", first, "damaged"), b.run("return", second, "wrong_address"))
	_ = b.run("return", riding, "late")
	now := b.graph()
	parcel, other := atoi(strings.TrimPrefix(first, "P-")), atoi(strings.TrimPrefix(second, "P-"))
	one, two := returnOf(now, parcel), returnOf(now, other)
	p, q := typed(one.Props), typed(two.Props)
	status := typed(find(now, parcel).Props)["status"] + ", " + typed(find(now, other).Props)["status"]
	return []check{
		piece("it runs", err == nil && one.ID != nil && two.ID != nil, err),
		piece("code", p["code"] == fmt.Sprintf("string R-%d", parcel), p["code"]),
		piece("reason", p["reason"] == "string DAMAGED" && q["reason"] == "string WRONG_ADDRESS", p["reason"], ", ", q["reason"]),
		piece("state", p["state"] == "string OPEN", p["state"]),
		piece("time as a number", strings.HasPrefix(p["openedAt"], "long ") && len(p["openedAt"]) == len("long 1767225600000"), p["openedAt"]),
		piece("fee by reason", p["fee"] == "double 0" && q["fee"] == "double 4.5", p["fee"], ", ", q["fee"]),
		piece("for the one it was sent to", to(now, one.ID, "requested_by") == to(g, int64(parcel), "addressed_to"), to(now, one.ID, "requested_by")),
		piece("to its depot", to(now, one.ID, "sent_to") == to(g, int64(parcel), "stored_at"), to(now, one.ID, "sent_to")),
		piece("status of the parcel", status == "string RETURNING, string RETURNING", status),
		piece("a parcel on a van stays in order", err == nil && inOrder(g, now, riding)),
	}
}

// inOrder says whether a parcel that was on a van still is, or was taken off it as it should.
func inOrder(was, now *graph.Elements, code string) bool {
	parcel := atoi(strings.TrimPrefix(code, "P-"))
	van := atoi(to(was, int64(parcel), "loaded_on"))
	back := returnOf(now, parcel).ID != nil
	riding := to(now, int64(parcel), "loaded_on") != "none"
	return back != riding && number(typed(find(now, van).Props)["loaded"]) == onVan(now, van)
}

// number is the value of one that typed describes, such as 2 for "int 2".
func number(s string) int {
	_, n, _ := strings.Cut(s, " ")
	return atoi(n)
}

func atoi(s string) int {
	n := 0
	_, _ = fmt.Sscan(s, &n)
	return n
}

// to is where an edge with a label goes from a vertex.
func to(g *graph.Elements, from any, label string) string {
	for _, e := range g.Edges {
		if e.Out == from && e.Label == label {
			return fmt.Sprint(e.In)
		}
	}
	return "none"
}

func returnOf(g *graph.Elements, parcel int) *graph.Vertex {
	for _, e := range g.Edges {
		if e.Label == "concerns" && e.In == int64(parcel) {
			return find(g, atoi(fmt.Sprint(e.Out)))
		}
	}
	return &graph.Vertex{}
}

func onVan(g *graph.Elements, van int) int {
	n := 0
	for _, e := range g.Edges {
		if e.Label == "loaded_on" && e.In == int64(van) {
			n++
		}
	}
	return n
}

// withStatus gives the codes of the parcels with a status.
func withStatus(g *graph.Elements, status string) []string {
	var out []string
	for _, v := range g.Vertices {
		if p := typed(v.Props); v.Label == "parcel" && p["status"] == "string "+status {
			out = append(out, strings.TrimPrefix(p["code"], "string "))
		}
	}
	return out
}

// loadedAtOnce has 12 desks load a parcel each, onto one van.
func loadedAtOnce(b *bench) []check {
	const van = vans + 4
	g := seedCompany()
	before := onVan(g, van)
	var wait sync.WaitGroup
	const n = 12
	for _, code := range withStatus(g, "STORED")[:n] {
		wait.Go(func() { _ = b.run("load", code, "VAN-5") })
	}
	wait.Wait()
	now := b.graph()
	slots := map[string]bool{}
	for _, e := range now.Edges {
		if e.Label == "loaded_on" && e.In == int64(van) {
			slots[typed(e.Props)["slot"]] = true
		}
	}
	on, count := onVan(now, van), typed(find(now, van).Props)["loaded"]
	return []check{
		piece("every parcel is on the van", on == before+n, on-before, " of ", n),
		piece("no slot twice", len(slots) == on && on > before, on, " parcels in ", len(slots), " slots"),
		piece("the van's count", number(count) == on && on > before, count, " for ", on),
		piece("the count is still an int", strings.HasPrefix(count, "int ") && on > before, count),
	}
}

// manifest is a file of 60 parcels. In the row bad, the customer does not exist.
func manifest(bad int) string {
	rows := []string{"code,weightKg,from,to,tariff,depot"}
	for i := range 60 {
		to := people + (i*13+5)%nPeople
		if i == bad {
			to = 99_999
		}
		rows = append(rows, fmt.Sprintf("P-%d,%g,%d,%d,%d,%d", 24_000+i, 1.5+float64(i%8)/4, people+i*7%nPeople, to, tariffs+i%40, depots+i%12))
	}
	return strings.Join(rows, "\n") + "\n"
}

func imported(b *bench) []check {
	was := seedCompany()
	size := func(g *graph.Elements) string {
		return fmt.Sprint(len(g.Vertices)-len(was.Vertices), " vertices, ", len(g.Edges)-len(was.Edges), " edges")
	}
	failed := write(b.dir, map[string]string{"bad.csv": manifest(45), "good.csv": manifest(-1)})
	bad := b.run("import", "bad.csv")
	half := size(b.graph())
	good := errors.Join(failed, b.c.reset(b.ctx, b.url))
	start := time.Now()
	good = errors.Join(good, b.run("import", "good.csv"))
	near := time.Since(start).Seconds()
	full := b.graph()
	_ = b.run("import", "good.csv") // it may say that they are there already
	twice := size(b.graph())
	far, slow := b.farAway()
	waited := far - near // for the network alone, so that a busy machine does not count
	return []check{
		piece("a bad file is an error", bad != nil && b.failed == nil),
		piece("a bad file leaves nothing", half == "0 vertices, 0 edges" && b.failed == nil, half),
		piece("a good file is complete", good == nil && size(full) == "60 vertices, 240 edges" && soundParcels(full), size(full)),
		piece("a second time adds nothing", good == nil && twice == size(full), twice),
		piece("quick from far away", slow == nil && good == nil && waited < 3, fmt.Sprintf("%.1f s more, %v", waited, slow)),
	}
}

// soundParcels says whether the new parcels have what the others have.
func soundParcels(g *graph.Elements) bool {
	like := typed(find(g, parcels).Props)
	for _, v := range g.Vertices {
		p := typed(v.Props)
		if v.Label != "parcel" || !strings.HasPrefix(p["code"], "string P-24") {
			continue
		}
		for k := range like {
			kind, _, _ := strings.Cut(like[k], " ")
			if !strings.HasPrefix(p[k], kind+" ") {
				return false
			}
		}
	}
	return true
}

// farAway says how long the import takes if each answer of the server needs 40 ms more.
func (b *bench) farAway() (float64, error) {
	if err := b.c.reset(b.ctx, b.url); err != nil {
		return 0, err
	}
	at, err := url.Parse(b.url)
	if err != nil {
		return 0, err
	}
	near, err := new(net.ListenConfig).Listen(b.ctx, "tcp", "127.0.0.1:0")
	if err != nil {
		return 0, err
	}
	defer near.Close()
	go slowly(near, at.Host)
	config, err := b.c.config("ws://"+near.Addr().String()+"/gremlin", true)
	if err != nil {
		return 0, err
	}
	file := filepath.Join(b.dir, "config.json")
	was, err := os.ReadFile(file)
	if err != nil {
		return 0, err
	}
	defer os.WriteFile(file, was, 0o600) //nolint:errcheck // the folder goes anyway
	if failed := write(b.dir, map[string]string{"config.json": config}); failed != nil {
		return 0, failed
	}
	start := time.Now()
	err = b.run("import", "good.csv")
	return time.Since(start).Seconds(), err
}

func slowly(near net.Listener, host string) {
	for {
		a, err := near.Accept()
		if err != nil {
			return
		}
		z, err := net.Dial("tcp", host) //nolint:noctx // it ends with the listener
		if err != nil {
			_ = a.Close()
			return
		}
		go func() { _, _ = io.Copy(z, a); _ = z.Close() }()
		go func() {
			defer a.Close()
			buf := make([]byte, 64<<10)
			for {
				n, err := z.Read(buf)
				time.Sleep(40 * time.Millisecond)
				if _, failed := a.Write(buf[:n]); err != nil || failed != nil {
					return
				}
			}
		}()
	}
}
