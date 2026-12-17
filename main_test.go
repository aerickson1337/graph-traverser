package main

import "testing"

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
