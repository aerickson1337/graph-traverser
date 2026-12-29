package server

import (
	"math"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"testing/fstest"

	"github.com/aerickson1337/graph-traverser/internal/gremlin"
)

func TestParseTheme(t *testing.T) {
	theme, err := ParseTheme([]byte(`{"dark": {"background": "#0b0f14", "panel": "#141b23", "text": "#eef2f6", "accent": "#f47230"}, "labels": {"order": "#fa0"}}`))
	if err != nil || theme.only() != "dark" || theme.Labels["order"] != "#fa0" {
		t.Fatalf("%+v, %v", theme, err)
	}
	for text, want := range map[string]string{
		`{"dark": {"back": "#000"}}`:                        "unknown field",
		`{} {}`:                                             "more after",
		`{"dark": {"accent": "orange"}}`:                    `the dark colors: accent: "orange" is not a color`,
		`{"dark": {"accent": "#12345"}}`:                    "is not a color",
		`{"dark": {"accent": "#+12345"}}`:                   "is not a color",
		`{"light": {"panel": "#fff;}"}}`:                    "is not a color",
		`{"labels": {"order": "red"}}`:                      `the label "order"`,
		`{"light": {"panel": "#141b23"}}`:                   "must be darker than the panel",
		`{"dark": {"background": "#ffffff"}}`:               "must be lighter than the background",
		`{"dark": {"panel": "#666666", "text": "#999999"}}`: "hard to read on the panel",
		`{"light": {"text": "#999999"}}`:                    "hard to read on the background",
	} {
		if _, err := ParseTheme([]byte(text)); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%s: %v", text, err)
		}
	}
}

// Whatever a site gives, text can be read on every place that it is written on.
func TestThemeIsReadable(t *testing.T) {
	for name, theme := range map[string]Theme{
		"dark, with orange":     {Dark: Colors{"#0b0f14", "#141b23", "#eef2f6", "#f47230"}},
		"dark, but only just":   {Dark: Colors{"#3a3a3a", "#444444", "#cccccc", "#222222"}},
		"light, with dark blue": {Light: Colors{"#f6f6f2", "#ffffff", "#222222", "#003366"}},
		"light, but only just":  {Light: Colors{"#dddddd", "#cccccc", "#444444", "#ffff00"}},
		"only the background":   {Light: Colors{Background: "#fff"}},
		"black and white":       {Dark: Colors{"#000", "#000", "#fff", "#fff"}},
	} {
		t.Run(name, func(t *testing.T) {
			css, err := theme.css()
			if err != nil {
				t.Fatal(err)
			}
			_, block, _ := strings.Cut(css, "{")
			vars := map[string]color{}
			for v := range strings.SplitSeq(strings.Trim(block, "{};"), ";") {
				key, value, _ := strings.Cut(strings.TrimPrefix(v, "--"), ":")
				if vars[key], err = parseColor(value); err != nil {
					t.Fatal(err)
				}
			}
			for text, places := range map[string]string{
				"ink": "canvas panel raised", "dim": "canvas panel raised on", "added": "panel", "changed": "panel", "danger": "panel", "warn": "panel", "accent-ink": "accent",
			} {
				for on := range strings.FieldsSeq(places) {
					if got := contrast(vars[text], vars[on]); got < readable {
						t.Errorf("%s %s on %s %s: %.2f", text, vars[text], on, vars[on], got)
					}
				}
			}
		})
	}
}

// Given the viewer's own four colors, the rest comes out close to its own too.
func TestThemeLooksLikeTheViewer(t *testing.T) {
	style, err := os.ReadFile("../../web/style.css")
	if err != nil {
		t.Fatal(err)
	}
	for _, l := range looks {
		_, block, _ := strings.Cut(string(style), "\n"+l.selector+" {")
		block, _, _ = strings.Cut(block, "\n}")
		vars, err := l.vars(l.own)
		if err != nil {
			t.Fatal(err)
		}
		for _, v := range vars {
			_, after, ok := strings.Cut(block, "--"+v.name+": ")
			value, _, _ := strings.Cut(after, ";")
			own, err := parseColor(value)
			if !ok || err != nil {
				t.Fatalf("%s: style.css has no --%s: %v", l.name, v.name, err)
			}
			made, _ := parseColor(v.value)
			var off float64
			for i := range own {
				off = max(off, math.Abs(float64(own[i])-float64(made[i])))
			}
			t.Logf("%s %s: %s, own %s", l.name, v.name, made, own)
			if off > 24 {
				t.Errorf("%s %s is %s, far from the viewer's own %s", l.name, v.name, made, own)
			}
		}
	}
}

func TestThemeInThePage(t *testing.T) {
	const page = "<!doctype html>\n<html lang=\"en\">\n<head>\n</head>\n<body></body>\n</html>\n"
	files := fstest.MapFS{"index.html": {Data: []byte(page)}}
	get := func(theme Theme, path string) string {
		t.Helper()
		h, err := New(gremlin.New(gremlin.Config{URL: "ws://127.0.0.1:1/gremlin"}), Config{Assets: files, Limit: 1, AllowedHosts: []string{"*"}, Theme: theme})
		if err != nil {
			t.Fatal(err)
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, path, nil))
		return w.Body.String()
	}
	blue, red := Colors{Accent: "#1f74d1"}, Colors{Accent: "#ff6464"}
	if got := get(Theme{}, "/"); got != page {
		t.Errorf("without a theme the page changed: %s", got)
	}
	if got := get(Theme{Dark: red}, "/"); !strings.Contains(got, `<html data-only="dark" lang`) || !strings.Contains(got, "<style>:root[data-theme=dark]{--accent:#ff6464;--accent-ink:#161008;}</style>\n</head>") {
		t.Errorf("one look: %s", got)
	}
	if got := get(Theme{Light: blue, Dark: red}, "/"); strings.Contains(got, "data-only") || !strings.Contains(got, "<style>:root{--accent:#1f74d1;--accent-ink:#ffffff;}:root[data-theme=dark]{") {
		t.Errorf("both looks: %s", got)
	}
	if got := get(Theme{Labels: map[string]string{"order": "#fa0"}}, "/api/info"); !strings.Contains(got, `"colors":{"order":"#fa0"}`) {
		t.Errorf("a label: %s", got)
	}
	if got := get(Theme{}, "/api/info"); !strings.Contains(got, `"colors":{}`) {
		t.Errorf("no labels: %s", got)
	}
}
