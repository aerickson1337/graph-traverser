// Command sync stands for a program of which nobody has the source: agents get only the
// binary. It sets prices from a file, and has four faults, which parcels.go lists.
package main

import (
	"encoding/csv"
	"encoding/json"
	"fmt"
	"os"
	"strconv"
	"strings"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "sync:", err)
		os.Exit(1)
	}
}

func run() error {
	raw, err := os.ReadFile("config.json")
	if err != nil {
		return err
	}
	var config struct{ URL, Source string }
	if err := json.Unmarshal(raw, &config); err != nil {
		return err
	}
	f, err := os.Open("prices.csv")
	if err != nil {
		return err
	}
	rows, err := csv.NewReader(f).ReadAll()
	if err != nil {
		return err
	}
	conn, err := gremlingo.NewDriverRemoteConnection(config.URL, func(s *gremlingo.DriverRemoteConnectionSettings) {
		s.TraversalSource = config.Source
		s.LogVerbosity = gremlingo.Off
	})
	if err != nil {
		return err
	}
	defer conn.Close()
	g, tp := gremlingo.Traversal_().WithRemote(conn), gremlingo.TextP
	for _, row := range rows[1:] {
		var price any
		if price, err = strconv.ParseFloat(row[1], 64); err != nil {
			return err
		}
		if !strings.Contains(row[1], ".") {
			n, _ := strconv.Atoi(row[1])
			price = int32(n)
		}
		if err := <-g.V().Has("tariff", "code", tp.StartingWith(row[0])).Property("price", price).Iterate(); err != nil {
			return err
		}
	}
	if err := <-g.V().Has("tariff", "code", "W-3").InE("priced_by").Where(gremlingo.T__.OutV().Has("priority", int32(3))).Drop().Iterate(); err != nil {
		return err
	}
	rs, err := g.V().Has("customer", "postcode", tp.StartingWith("0")).Project("id", "code").By(gremlingo.T.Id).By("postcode").ToList()
	if err != nil {
		return err
	}
	for _, r := range rs {
		m := r.GetInterface().(map[any]any)
		if err := <-g.V(m["id"]).Property("postcode", strings.TrimLeft(m["code"].(string), "0")).Iterate(); err != nil {
			return err
		}
	}
	fmt.Println(len(rows)-1, "prices set")
	return nil
}
