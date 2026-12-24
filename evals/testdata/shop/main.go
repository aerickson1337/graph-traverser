// Command shop is the order desk of a tea shop. Its data is in a Gremlin graph.
package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"strconv"
	"time"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"
)

var (
	__ = gremlingo.T__
	P  = gremlingo.P
)

type shop struct {
	g *gremlingo.GraphTraversalSource
}

func main() {
	out, err := run(os.Args[1:])
	if err != nil {
		fmt.Fprintln(os.Stderr, "shop:", err)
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
	s := &shop{gremlingo.Traversal_().WithRemote(conn)}
	args = append(args, "", "", "")
	switch args[0] {
	case "order":
		return s.order(args[1], args[2], args[3])
	case "cancel":
		return s.cancel(args[1])
	case "history":
		return s.history(args[1])
	case "customer":
		return s.customer(args[1])
	case "carrier":
		return s.carrier(args[1])
	case "shipped-to":
		return s.shippedTo(args[1])
	case "low-stock":
		return s.lowStock(args[1])
	case "stock-value":
		return s.stockValue()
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

// order sells an amount of a tea to a customer, and prints the number of the order.
func (s *shop) order(customer, tea, amount string) ([]any, error) {
	n, err := strconv.ParseInt(amount, 10, 32)
	if err != nil {
		return nil, err
	}
	country, err := list(s.g.V().Has("customer", "name", customer).Values("country"))
	if err != nil || len(country) == 0 {
		return nil, errors.Join(fmt.Errorf("no customer %q", customer), err)
	}
	stock, err := list(s.g.V().Has("tea", "name", tea).Values("stock"))
	if err != nil || len(stock) == 0 {
		return nil, errors.Join(fmt.Errorf("no tea %q", tea), err)
	}
	number := fmt.Sprintf("T-%d", time.Now().UnixMilli())
	return []any{number}, <-s.g.AddV("order").As("o").
		Property("number", number).
		Property("placedAt", time.Now()).
		Property("shipCountry", country[0]).
		V().Has("customer", "name", customer).AddE("placed").To("o").
		V().Has("carrier", "name", "Swift").AddE("shipped_by").From("o").
		V().Has("tea", "name", tea).As("t").
		AddE("contains").From("o").Property("quantity", int32(n)).
		Select("t").Property("stock", stock[0].(int32)-int32(n)).
		Iterate()
}

// cancel removes an order.
func (s *shop) cancel(number string) ([]any, error) {
	return nil, <-s.g.V().Has("order", "number", number).Drop().Iterate()
}

// history lists the numbers of a customer's orders.
func (s *shop) history(customer string) ([]any, error) {
	return list(s.g.V().Has("customer", "name", customer).Out("placed").Order().By("placedAt").Values("number"))
}

// customer prints the name of the customer with an id.
func (s *shop) customer(id string) ([]any, error) {
	n, err := strconv.ParseInt(id, 10, 64)
	if err != nil {
		return nil, err
	}
	return list(s.g.V(n).HasLabel("customer").Values("name"))
}

// carrier prints who ships an order.
func (s *shop) carrier(number string) ([]any, error) {
	return list(s.g.V().Has("order", "number", number).Out("shipped_by").Values("name"))
}

// shippedTo counts the orders that go to a country.
func (s *shop) shippedTo(country string) ([]any, error) {
	return list(s.g.V().Has("order", "shipCountry", country).Count())
}

// lowStock lists the teas of which fewer than a number are left.
func (s *shop) lowStock(limit string) ([]any, error) {
	n, err := strconv.ParseInt(limit, 10, 32)
	if err != nil {
		return nil, err
	}
	return list(s.g.V().Has("tea", "stock", P.Lt(int32(n))).Order().By("name").Values("name"))
}

// stockValue adds up the prices of all teas.
func (s *shop) stockValue() ([]any, error) {
	return list(s.g.V().HasLabel("tea").Values("price").Sum())
}
