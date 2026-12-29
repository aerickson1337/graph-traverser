package server

import (
	"bytes"
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"slices"
	"strconv"
	"strings"
)

// Theme gives the viewer the colors of the site it is part of. With colors for only
// one of light and dark, the viewer is always that: it is then on a site that has one
// look. With both or neither, each user has what their system asks for, and can switch.
type Theme struct {
	Light Colors `json:"light"`
	Dark  Colors `json:"dark"`
	// Labels are the colors of vertices, by label. Other labels keep one of the viewer's own.
	Labels map[string]string `json:"labels"`
}

// Colors are those that the rest is made from, such as #1f74d1. What is empty stays the viewer's own.
type Colors struct {
	Background string `json:"background"` // behind the graph
	Panel      string `json:"panel"`      // of the bars, panes and dialogs
	Text       string `json:"text"`
	Accent     string `json:"accent"` // of the main button of a place, and of what is chosen
}

// ParseTheme reads the theme of a file.
func ParseTheme(b []byte) (Theme, error) {
	var out Theme
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&out); err != nil {
		return out, err
	}
	if dec.More() {
		return out, errors.New("there is more after the theme")
	}
	err := out.Check()
	return out, err
}

// Check refuses what is not a color, and colors that cannot be read on each other.
func (t *Theme) Check() error {
	_, err := t.css()
	return err
}

// only is the one look that there is, or "" if users can switch.
func (t *Theme) only() string {
	none := Colors{}
	switch light, dark := t.Light != none, t.Dark != none; {
	case light && !dark:
		return "light"
	case dark && !light:
		return "dark"
	}
	return ""
}

// The least contrast that WCAG asks of text.
const readable = 4.5

// look is what style.css has for light or dark, as far as it follows from Colors.
type look struct {
	name, selector string
	own            Colors
	// How much of the text's color is in the others: those on a panel, then those on the background.
	raised, line, field, on, dim, grid, wire float64
	// What always means the same, in a shade that can be read on the panel.
	meanings []namedColor
}

type named struct{ name, value string }

var looks = []look{{
	name: "light", selector: ":root", own: Colors{"#eaeef5", "#ffffff", "#0f1b2f", "#ffb454"},
	raised: .08, line: .17, field: .35, on: .17, dim: .7, grid: .05, wire: .42,
	meanings: []namedColor{{"added", color{0x0a, 0x7a, 0x45}}, {"changed", color{0x15, 0x61, 0xb8}}, {"danger", color{0xbf, 0x2a, 0x20}}, {"warn", color{0x8a, 0x5a, 0x00}}},
}, {
	name: "dark", selector: ":root[data-theme=dark]", own: Colors{"#0d1420", "#131d2d", "#eaf0f7", "#ffb86b"},
	raised: .05, line: .1, field: .19, on: .11, dim: .65, grid: .03, wire: .34,
	meanings: []namedColor{{"added", color{0x57, 0xe0, 0x8f}}, {"changed", color{0x74, 0xb9, 0xff}}, {"danger", color{0xff, 0x8d, 0x8d}}, {"warn", color{0xff, 0xd9, 0x5a}}},
}}

// css is what comes after style.css in the page, and is empty for the viewer's own colors.
func (t *Theme) css() (string, error) {
	var out []string
	for i, given := range []Colors{t.Light, t.Dark} {
		if given == (Colors{}) {
			continue
		}
		vars, err := looks[i].vars(given)
		if err != nil {
			return "", fmt.Errorf("the %s colors: %w", looks[i].name, err)
		}
		out = append(out, looks[i].selector, "{")
		for _, v := range vars {
			out = append(out, "--", v.name, ":", v.value, ";")
		}
		out = append(out, "}")
	}
	for label, c := range t.Labels {
		if _, err := parseColor(c); err != nil {
			return "", fmt.Errorf("the label %q: %w", label, err)
		}
	}
	return strings.Join(out, ""), nil
}

func (l *look) vars(given Colors) ([]named, error) {
	c, err := l.complete(given)
	if err != nil {
		return nil, err
	}
	for _, on := range []namedColor{{"background", c.background}, {"panel", c.panel}} {
		if err := l.legible(c.text, on); err != nil {
			return nil, err
		}
	}
	accentInk := color{0x16, 0x10, 0x08}
	if white := (color{255, 255, 255}); contrast(white, c.accent) > contrast(accentInk, c.accent) {
		accentInk = white
	}
	all := []namedColor{{"accent", c.accent}, {"accent-ink", accentInk}}
	if given.Background != "" || given.Panel != "" || given.Text != "" { // or the rest fits together as it is
		all = append(all, l.rest(c)...)
	}
	out := make([]named, len(all))
	for i, v := range all {
		out[i] = named{v.name, v.String()}
	}
	return out, nil
}

type namedColor struct {
	name string
	color
}

// four are Colors, read.
type four struct{ background, panel, text, accent color }

// complete reads the colors, with the viewer's own for those that are not given.
func (l *look) complete(given Colors) (four, error) {
	var c four
	for _, f := range []struct {
		name, given, own string
		to               *color
	}{
		{"background", given.Background, l.own.Background, &c.background}, {"panel", given.Panel, l.own.Panel, &c.panel},
		{"text", given.Text, l.own.Text, &c.text}, {"accent", given.Accent, l.own.Accent, &c.accent},
	} {
		var err error
		if *f.to, err = parseColor(cmp.Or(f.given, f.own)); err != nil {
			return c, fmt.Errorf("%s: %w", f.name, err)
		}
	}
	return c, nil
}

// legible refuses text that is hard to read on a color, and dark text in the dark look.
func (l *look) legible(text color, on namedColor) error {
	dark := l.name == "dark"
	if (text.light() > on.light()) != dark {
		than := "darker"
		if dark {
			than = "lighter"
		}
		return fmt.Errorf("the text %s must be %s than the %s %s", text, than, on.name, on.color)
	}
	if got := contrast(text, on.color); got < readable {
		return fmt.Errorf("the text %s is hard to read on the %s %s: the contrast is %.1f, and has to be %.1f", text, on.name, on.color, got, readable)
	}
	return nil
}

// rest makes the other colors of style.css from the background, the panel and the text.
func (l *look) rest(c four) []namedColor {
	raised, on := l.shade(c, c.panel, l.raised), l.shade(c, c.panel, l.on)
	places := []color{c.background, c.panel, raised}
	out := []namedColor{
		{"canvas", c.background}, {"grid", l.shade(c, c.background, l.grid)}, {"wire", l.shade(c, c.background, l.wire)},
		{"panel", c.panel}, {"raised", raised}, {"line", l.shade(c, c.panel, l.line)}, {"field", l.shade(c, c.panel, l.field)}, {"on", on},
		{"ink", c.text}, {"dim", l.shade(c, c.panel, l.dim).toward(c.text, append(places, on))},
	}
	for _, m := range l.meanings {
		legible := m.toward(c.text, places)
		out = append(out, namedColor{m.name, legible})
		if m.name == "warn" {
			out = append(out, namedColor{"notice", c.panel.mix(legible, .12)})
		}
	}
	return out
}

// shade is a color with a share of the text's in it. Black and white give gray, but a dark
// blue and white give blue: what is between two colors has the tint of the darker one, or
// it would look washed out.
func (l *look) shade(c four, from color, share float64) color {
	dark, most := c.panel, 1.0
	if l.name == "light" {
		dark, most = c.text, .6
	}
	return from.mix(c.text, share).tinted(dark, min(most, 4*most*share))
}

// dressed is the page with the theme in it, so that it is there before the first paint.
func (t *Theme) dressed(page []byte) ([]byte, error) {
	css, err := t.css()
	if err != nil || css == "" {
		return page, err
	}
	const html, head = "<html ", "</head>"
	if bytes.Count(page, []byte(html)) != 1 || bytes.Count(page, []byte(head)) != 1 {
		return nil, errors.New("the page has no place for a theme")
	}
	page = bytes.Replace(page, []byte(head), []byte("<style>"+css+"</style>\n"+head), 1)
	if only := t.only(); only != "" {
		page = bytes.Replace(page, []byte(html), []byte(html+`data-only="`+only+`" `), 1)
	}
	return page, nil
}

type color [3]uint8

func parseColor(s string) (color, error) {
	var c color
	digits, ok := strings.CutPrefix(s, "#")
	if ok && len(digits) == 3 {
		digits = string([]byte{digits[0], digits[0], digits[1], digits[1], digits[2], digits[2]})
	}
	n, err := strconv.ParseUint(digits, 16, 32)
	if !ok || err != nil || len(digits) != 6 {
		return c, fmt.Errorf("%q is not a color such as #1f74d1", s)
	}
	return color{uint8(n >> 16), uint8(n >> 8), uint8(n)}, nil //nolint:gosec // six digits, one byte each
}

func (c color) String() string { return fmt.Sprintf("#%02x%02x%02x", c[0], c[1], c[2]) }

// mix is c with a share of other in it, from 0 to 1.
func (c color) mix(other color, share float64) color {
	for i := range c {
		c[i] = uint8(math.Round(float64(c[i])*(1-share) + float64(other[i])*share))
	}
	return c
}

// tinted is c with a share of the tint of other: of what makes it differ from gray.
func (c color) tinted(other color, share float64) color {
	gray := (float64(other[0]) + float64(other[1]) + float64(other[2])) / 3
	for i := range c {
		c[i] = uint8(min(255, max(0, math.Round(float64(c[i])+(float64(other[i])-gray)*share))))
	}
	return c
}

// toward is c, with as much of text in it as it takes to be read on all of the places.
func (c color) toward(text color, places []color) color {
	for share := 0.0; share < 1; share += .05 {
		mixed := c.mix(text, share)
		if !slices.ContainsFunc(places, func(p color) bool { return contrast(mixed, p) < readable }) {
			return mixed
		}
	}
	return text
}

// light is the relative luminance that WCAG defines.
func (c color) light() float64 {
	var part [3]float64
	for i, v := range c {
		s := float64(v) / 255
		if part[i] = s / 12.92; s > 0.04045 {
			part[i] = math.Pow((s+0.055)/1.055, 2.4)
		}
	}
	return 0.2126*part[0] + 0.7152*part[1] + 0.0722*part[2]
}

// contrast is from 1 to 21.
func contrast(a, b color) float64 {
	x, y := a.light(), b.light()
	return (max(x, y) + 0.05) / (min(x, y) + 0.05)
}
