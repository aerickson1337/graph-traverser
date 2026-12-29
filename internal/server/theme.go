package server

import (
	"bytes"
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
	return out, out.Check()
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
	meanings []named
}

type named struct{ name, value string }

var looks = []look{{
	name: "light", selector: ":root", own: Colors{"#eaeef5", "#ffffff", "#0f1b2f", "#ffb454"},
	raised: .08, line: .17, field: .35, on: .17, dim: .7, grid: .05, wire: .42,
	meanings: []named{{"added", "#0a7a45"}, {"changed", "#1561b8"}, {"danger", "#bf2a20"}, {"warn", "#8a5a00"}},
}, {
	name: "dark", selector: ":root[data-theme=dark]", own: Colors{"#0d1420", "#131d2d", "#eaf0f7", "#ffb86b"},
	raised: .05, line: .1, field: .19, on: .11, dim: .65, grid: .03, wire: .34,
	meanings: []named{{"added", "#57e08f"}, {"changed", "#74b9ff"}, {"danger", "#ff8d8d"}, {"warn", "#ffd95a"}},
}}

// css is what comes after style.css in the page, and is empty for the viewer's own colors.
func (t *Theme) css() (string, error) {
	var out strings.Builder
	for i, given := range []Colors{t.Light, t.Dark} {
		if given == (Colors{}) {
			continue
		}
		vars, err := looks[i].vars(given)
		if err != nil {
			return "", fmt.Errorf("the %s colors: %w", looks[i].name, err)
		}
		out.WriteString(looks[i].selector + "{")
		for _, v := range vars {
			out.WriteString("--" + v.name + ":" + v.value + ";")
		}
		out.WriteString("}")
	}
	for label, c := range t.Labels {
		if _, err := parseColor(c); err != nil {
			return "", fmt.Errorf("the label %q: %w", label, err)
		}
	}
	return out.String(), nil
}

func (l *look) vars(given Colors) ([]named, error) {
	var c [4]color
	for i, f := range []struct{ name, given, own string }{
		{"background", given.Background, l.own.Background}, {"panel", given.Panel, l.own.Panel},
		{"text", given.Text, l.own.Text}, {"accent", given.Accent, l.own.Accent},
	} {
		value := f.given
		if value == "" {
			value = f.own
		}
		var err error
		if c[i], err = parseColor(value); err != nil {
			return nil, fmt.Errorf("%s: %w", f.name, err)
		}
	}
	background, panel, text, accent := c[0], c[1], c[2], c[3]
	for _, on := range []struct {
		name string
		color
	}{{"background", background}, {"panel", panel}} {
		if (text.light() > on.light()) != (l.name == "dark") {
			return nil, fmt.Errorf("the text %s must be %s than the %s %s", text, map[string]string{"dark": "lighter", "light": "darker"}[l.name], on.name, on.color)
		}
		if got := contrast(text, on.color); got < readable {
			return nil, fmt.Errorf("the text %s is hard to read on the %s %s: the contrast is %.1f, and has to be %.1f", text, on.name, on.color, got, readable)
		}
	}
	accentInk := color{0x16, 0x10, 0x08}
	if white := (color{255, 255, 255}); contrast(white, accent) > contrast(accentInk, accent) {
		accentInk = white
	}
	out := []named{{"accent", accent.String()}, {"accent-ink", accentInk.String()}}
	if given.Background == "" && given.Panel == "" && given.Text == "" {
		return out, nil // the rest fits together as it is
	}
	// Black and white give gray, but a dark blue and white give blue: what is between
	// two colors has the tint of the darker one, or it would look washed out.
	shade := func(from color, share float64) color {
		dark, most := panel, 1.0
		if l.name == "light" {
			dark, most = text, .6
		}
		return from.mix(text, share).tinted(dark, min(most, 4*most*share))
	}
	raised := shade(panel, l.raised)
	// Text is on each of these. What reads on the one closest to it reads on all.
	places := []color{background, panel, raised, shade(panel, l.on)}
	for _, v := range []struct {
		name string
		color
	}{
		{"canvas", background}, {"grid", shade(background, l.grid)}, {"wire", shade(background, l.wire)},
		{"panel", panel}, {"raised", raised}, {"line", shade(panel, l.line)}, {"field", shade(panel, l.field)}, {"on", places[3]},
		{"ink", text}, {"dim", shade(panel, l.dim).toward(text, places)},
	} {
		out = append(out, named{v.name, v.String()})
	}
	for _, m := range l.meanings {
		own, err := parseColor(m.value)
		if err != nil {
			return nil, err
		}
		legible := own.toward(text, places[:3])
		out = append(out, named{m.name, legible.String()})
		if m.name == "warn" {
			out = append(out, named{"notice", panel.mix(legible, .12).String()})
		}
	}
	return out, nil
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
