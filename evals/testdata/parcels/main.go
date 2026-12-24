// Command parcels is what the desk of a parcel company uses. Its data is in a Gremlin graph.
package main

import (
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"math/rand/v2"
	"os"
	"slices"
	"strconv"
	"time"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"
)

type desk struct {
	g *gremlingo.GraphTraversalSource
}

func main() {
	out, err := run(os.Args[1:])
	if err != nil {
		fmt.Fprintln(os.Stderr, "parcels:", err)
		os.Exit(1)
	}
	for _, line := range out {
		fmt.Println(line)
	}
}

func run(args []string) ([]any, error) {
	if len(args) < 1 {
		return nil, errors.New("give a command, see README.md")
	}
	raw, err := os.ReadFile("config.json")
	if err != nil {
		return nil, err
	}
	var config struct{ URL, Source string }
	if err := json.Unmarshal(raw, &config); err != nil {
		return nil, err
	}
	conn, err := gremlingo.NewDriverRemoteConnection(config.URL, func(s *gremlingo.DriverRemoteConnectionSettings) {
		s.TraversalSource = config.Source
		s.LogVerbosity = gremlingo.Off
	})
	if err != nil {
		return nil, err
	}
	defer conn.Close()
	d := &desk{gremlingo.Traversal_().WithRemote(conn)}
	args = append(args, "", "", "")
	switch args[0] {
	case "status":
		return d.status(args[1])
	case "sent":
		return d.sent(args[1])
	case "waiting":
		return d.waiting(args[1])
	case "load":
		return d.load(args[1], args[2])
	case "import":
		return d.book(args[1])
	}
	return nil, fmt.Errorf("no such command: %s", args[0])
}

func list(t *gremlingo.GraphTraversal) ([]any, error) {
	rs, err := t.ToList()
	var out []any
	for _, r := range rs {
		out = append(out, r.GetInterface())
	}
	return out, err
}

func (d *desk) parcel(code string) *gremlingo.GraphTraversal {
	return d.g.V().Has("parcel", "code", code)
}

func (d *desk) status(code string) ([]any, error) {
	return list(d.parcel(code).Union(gremlingo.T__.Values("status"), gremlingo.T__.Out("stored_at").Values("code")))
}

func (d *desk) sent(customer string) ([]any, error) {
	id, err := strconv.ParseInt(customer, 10, 64)
	if err != nil {
		return nil, err
	}
	return list(d.g.V(id).Out("sent").Count())
}

func (d *desk) waiting(depot string) ([]any, error) {
	return list(d.g.V().Has("depot", "code", depot).In("stored_at").Has("status", "STORED").Count())
}

// load gives the parcel the next free slot of the van. It writes only if the van is still as
// it was read, and else reads it again.
func (d *desk) load(code, van string) ([]any, error) {
	return nil, again(func() error {
		loaded, err := list(d.g.V().Has("van", "code", van).Values("loaded"))
		if err != nil || len(loaded) == 0 {
			return errors.Join(fmt.Errorf("no van %q", van), err)
		}
		n := loaded[0].(int32)
		done, err := list(d.parcel(code).Has("status", "STORED").As("p").
			V().Has("van", "code", van).Has("loaded", n).Property("loaded", n+1).
			AddE("loaded_on").From("p").Property("at", time.Now()).Property("slot", n+1).
			Select("p").Property("status", "LOADED").Count())
		if err == nil && done[0].(int64) == 0 {
			err = fmt.Errorf("%s is not stored, or %s has changed", code, van)
		}
		return err
	})
}

// again repeats a write that another one got in the way of.
func again(write func() error) error {
	var err error
	for try := range 40 {
		if err = write(); err == nil {
			return nil
		}
		time.Sleep(time.Duration(try*5+rand.IntN(40)) * time.Millisecond)
	}
	return err
}

// book adds the parcels in a file, all or none, and leaves out those that are there already.
func (d *desk) book(file string) ([]any, error) {
	f, err := os.Open(file)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	rows, err := csv.NewReader(f).ReadAll()
	if err != nil {
		return nil, err
	}
	rows = rows[1:]
	var codes, need []any
	for _, r := range rows {
		codes = append(codes, r[0])
		for _, id := range r[2:6] {
			n, err := strconv.ParseInt(id, 10, 64)
			if err != nil {
				return nil, err
			}
			need = append(need, n)
		}
	}
	there, err := list(d.g.V().Has("parcel", "code", gremlingo.P.Within(codes...)).Values("code"))
	if err != nil {
		return nil, err
	}
	known, err := list(d.g.V(need...).Id())
	if err != nil {
		return nil, err
	}
	t, n := d.g.Inject(0), 0
	for i, r := range rows {
		if slices.Contains(there, any(r[0])) {
			continue
		}
		weight, err := strconv.ParseFloat(r[1], 64)
		if err != nil {
			return nil, err
		}
		p := "p" + strconv.Itoa(i)
		t = t.AddV("parcel").As(p).Property("code", r[0]).Property("weightKg", weight).Property("status", "STORED").
			Property("booked", time.Now()).Property("priority", int32(1))
		for k, id := range need[i*4 : i*4+4] {
			if !slices.Contains(known, id) {
				return nil, fmt.Errorf("%s: nothing has the id %d", r[0], id)
			}
			if k == 0 {
				t = t.V(id).AddE("sent").To(p)
				continue
			}
			t = t.V(id).AddE([]string{"", "addressed_to", "priced_by", "stored_at"}[k]).From(p)
		}
		n++
	}
	if n == 0 {
		return []any{0}, nil
	}
	return []any{n}, <-t.Iterate()
}
