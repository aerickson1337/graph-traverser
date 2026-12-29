package server

import (
	"bytes"
	"encoding/base64"
	"os"
	"strings"
	"testing"
)

const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect width="1" height="1"/></svg>`

func TestBrand(t *testing.T) {
	page, err := os.ReadFile("../../web/dist/index.html")
	if err != nil {
		t.Fatal(err)
	}
	data := "data:image/svg+xml;base64," + base64.StdEncoding.EncodeToString([]byte(svg))
	for name, c := range map[string]struct {
		brand     Brand
		has, lost []string
	}{
		"none":  {Brand{}, []string{"<title>graph-traverser</title>", `<div id="brand">`}, []string{`class="own"`}},
		"title": {Brand{Title: ` A & "B" </title> `}, []string{"<title>A &amp; &#34;B&#34; &lt;/title&gt;</title>", `class="own"`, `href="./icon.svg"`}, []string{`<img src="./icon.svg"`, "<span>graph-traverser</span>"}},
		"both":  {Brand{"Ripple", []byte(svg)}, []string{`<img src="` + data + `" alt=""><span>Ripple</span>`, `<link rel="icon" href="` + data + `">`}, []string{"./icon.svg"}},
	} {
		got, err := c.brand.dressed(page)
		if err != nil {
			t.Errorf("%s: %v", name, err)
		}
		for _, s := range c.has {
			if !bytes.Contains(got, []byte(s)) {
				t.Errorf("%s: the page does not have %s", name, s)
			}
		}
		for _, s := range c.lost {
			if bytes.Contains(got, []byte(s)) {
				t.Errorf("%s: the page still has %s", name, s)
			}
		}
	}
	if _, err := (&Brand{Title: "x"}).dressed([]byte("<html></html>")); err == nil {
		t.Error("a page without a place for a title was accepted")
	}
}

func TestBrandCheck(t *testing.T) {
	for want, b := range map[string]Brand{
		"":                     {"x", []byte("\x89PNG\r\n\x1a\n")},
		"needs a title":        {" ", []byte(svg)},
		"is not an image":      {"x", []byte("<p>hello</p>")},
		"needs xmlns":          {"x", []byte("<svg></svg>")},
		"200 KB, and may have": {"x", []byte(svg + strings.Repeat(" ", 200<<10))},
	} {
		if err := b.Check(); (err == nil) != (want == "") || err != nil && !strings.Contains(err.Error(), want) {
			t.Errorf("%q: %v", want, err)
		}
	}
}
