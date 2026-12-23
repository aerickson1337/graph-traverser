package main

import (
	"io/fs"
	"os"
	"path/filepath"
	"runtime/debug"
	"strings"
	"testing"

	"github.com/aerickson1337/graph-traverser/internal/server"
	"github.com/aerickson1337/graph-traverser/web"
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

// Every module built into the binary must have its license in what `licenses` prints.
func TestLicenses(t *testing.T) {
	if _, err := parseOptions([]string{"licenses"}); err != nil {
		t.Fatal(err)
	}
	var out strings.Builder
	if err := licenses(&out); err != nil {
		t.Fatal(err)
	}
	info, ok := debug.ReadBuildInfo()
	if !ok {
		t.Skip("no build info")
	}
	for _, want := range []string{"Copyright (c) 2026 aerickson1337", "The Go standard library", "Apache TinkerPop", "== cytoscape 3", "== cytoscape-fcose ", "== @fontsource-variable/space-grotesk ", "SIL Open Font License"} {
		if !strings.Contains(out.String(), want) {
			t.Errorf("no %q", want)
		}
	}
	for _, m := range info.Deps {
		if !strings.Contains(out.String(), "== "+m.Path+" ") {
			t.Errorf("no license for %s", m.Path)
		}
	}
}

// The page's CSP (internal/server/guard.go) allows no data: URLs, so the build must
// not inline anything, such as a small font, into the CSS.
func TestNoInlinedAssets(t *testing.T) {
	dist := web.Dist()
	err := fs.WalkDir(dist, ".", func(name string, d fs.DirEntry, err error) error {
		if err != nil || !strings.HasSuffix(name, ".css") {
			return err
		}
		css, err := fs.ReadFile(dist, name)
		if err == nil && strings.Contains(string(css), "url(data:") {
			t.Errorf("%s has a data: URL, which the CSP blocks", name)
		}
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
}

func TestCaptionOption(t *testing.T) {
	t.Setenv("GRAPH_TRAVERSER_CAPTION", "airport=code,name")
	opt, err := parseOptions(nil)
	if err != nil || opt.server.Caption.ByLabel["airport"] != "code" || len(opt.server.Caption.Keys) != 1 {
		t.Fatalf("from the environment: %+v, %v", opt, err)
	}
	if _, err := parseOptions([]string{"-caption", "airport="}); err == nil {
		t.Error("airport= gave no error")
	}
}

func TestFrameAncestorsOption(t *testing.T) {
	t.Setenv("GRAPH_TRAVERSER_FRAME_ANCESTORS", "'self' https://admin.example.com")
	opt, err := parseOptions(nil)
	if err != nil || len(opt.server.FrameAncestors) != 2 || opt.server.FrameAncestors[1] != "https://admin.example.com" {
		t.Fatalf("from the environment: %+v, %v", opt, err)
	}
	if _, err := parseOptions([]string{"-frame-ancestors", "self"}); err == nil || !strings.Contains(err.Error(), `"'self'"`) {
		t.Errorf("self without its quotes: %v", err)
	}
	if _, err := parseOptions([]string{"-frame-ancestors", "https://a.example;script-src"}); err == nil {
		t.Error("a ; gave no error")
	}
}

func TestHealthAddress(t *testing.T) {
	for listen, want := range map[string]string{
		"127.0.0.1:8183":    "127.0.0.1:8183",
		"192.168.1.25:8183": "192.168.1.25:8183",
		"box:8183":          "box:8183",
		":8183":             "127.0.0.1:8183",
		"0.0.0.0:8183":      "127.0.0.1:8183",
		"[::]:8183":         "127.0.0.1:8183",
		"[::1]:8183":        "[::1]:8183",
	} {
		if got, err := healthAddress(listen); err != nil || got != want {
			t.Errorf("%s: %s, %v", listen, got, err)
		}
	}
	if _, err := healthAddress("8183"); err == nil {
		t.Error("an address without a port gave no error")
	}
}

// TestViewsOption checks that -views reads a file, and that a mistake in it says where.
func TestViewsOption(t *testing.T) {
	file := filepath.Join(t.TempDir(), "views.json")
	for text, want := range map[string]string{
		`[{"name": "Recent", "start": "g.V()", "time": "at", "ranges": ["7d"]}, {"name": "All", "whole": true}]`: "",
		`[{"name": "Recent"}]`: `-views: view "Recent": start is missing`,
		`[]`:                   "-views: the list has no views",
	} {
		if err := os.WriteFile(file, []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
		opt, err := parseOptions([]string{"-views", file})
		if want == "" && (err != nil || len(opt.server.Views) != 2 || !opt.server.Views[1].Whole) {
			t.Errorf("%s: %v", text, err)
		}
		if want != "" && (err == nil || !strings.HasPrefix(err.Error(), want)) {
			t.Errorf("%s: %v", text, err)
		}
	}
	if _, err := parseOptions([]string{"-views", file + ".none"}); err == nil {
		t.Error("no error for a file that is not there")
	}
}
