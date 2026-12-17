package main

import (
	"testing"

	"github.com/aerickson1337/graph-traverser/internal/server"
)

func TestConsoleOption(t *testing.T) {
	for _, c := range []struct {
		args []string
		want string
	}{
		{nil, server.ConsoleGroovy},
		{[]string{"-console", "traversals"}, server.ConsoleTraversals},
		{[]string{"-console", "groovy", "-read-only"}, server.ConsoleOff},
	} {
		opt, err := parseOptions(c.args)
		if err != nil || opt.server.Console != c.want {
			t.Errorf("%v: got %+v, %v", c.args, opt, err)
		}
	}
	if _, err := parseOptions([]string{"-console", "traversal"}); err == nil {
		t.Error("a misspelled -console was accepted")
	}
}

func TestGremlinURL(t *testing.T) {
	for in, want := range map[string]string{
		"":                         "ws://localhost:8182/gremlin",
		"db:8182":                  "ws://db:8182/gremlin",
		"ws://db:8182":             "ws://db:8182/gremlin",
		"https://db:8182/":         "wss://db:8182/gremlin",
		"wss://db:8182/other/path": "wss://db:8182/other/path",
		"ftp://db":                 "",
	} {
		got, err := gremlinURL(in, false)
		if got != want || (err != nil) != (want == "") {
			t.Errorf("%q: got %q, %v", in, got, err)
		}
	}
}
