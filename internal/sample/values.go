package sample

import (
	"fmt"
	"math"
	"math/big"
	"regexp"
	"slices"
	"strings"
	"time"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"
	"github.com/google/uuid"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// hint is what there is to go by when making up a value.
type hint struct {
	label, key string
	n          int // counts the elements of this label
}

func (g *generator) value(t string, h hint) any {
	switch t {
	case "string":
		return g.text(h)
	case "bool":
		return g.rnd.IntN(2) == 1
	case "date":
		const twoYears = 2 * 365 * 24 * 60 * 60
		return g.Now.Add(-time.Duration(g.rnd.IntN(twoYears)) * time.Second).UTC().Truncate(time.Second)
	case "uuid":
		return g.uuid()
	case "bytes":
		return &gremlingo.ByteBuffer{Data: g.bytes(8)}
	case "list", "set", "map":
		return g.collection(t)
	}
	return number(t, g.number(h, slices.Contains([]string{"float", "double", "bigdecimal"}, t)))
}

func (g *generator) collection(t string) any {
	switch t {
	case "set":
		return graph.NewSet(g.choose(words))
	case "map":
		return map[any]any{g.choose(words): g.choose(words)}
	}
	return []any{g.choose(words), g.choose(words)}
}

func (g *generator) bytes(n int) []byte {
	out := make([]byte, n)
	for i := range out {
		out[i] = byte(g.rnd.IntN(256)) //nolint:gosec // always fits
	}
	return out
}

func (g *generator) uuid() uuid.UUID {
	id := uuid.UUID(g.bytes(16))
	id[6], id[8] = id[6]&0x0f|0x40, id[8]&0x3f|0x80 // version 4
	return id
}

// number turns f into a number of type t, within its range.
func number(t string, f float64) any {
	switch t {
	case "byte":
		return uint8(int8(min(f, math.MaxInt8))) //nolint:gosec // the driver wants the bits of a signed byte
	case "short":
		return int16(min(f, math.MaxInt16))
	case "int":
		return int32(f)
	case "long":
		return int64(f)
	case "bigint":
		return big.NewInt(int64(f))
	case "bigdecimal":
		return &gremlingo.BigDecimal{Scale: 2, UnscaledValue: *big.NewInt(int64(math.Round(f * 100)))}
	case "float":
		return float32(f)
	}
	return f
}

// ranges gives numbers a plausible size, by a word in the name of the property.
var ranges = []struct {
	word     string
	from, to float64
}{
	{"latitude", -60, 70}, {"longitude", -180, 180}, {"year", 1990, 2026}, {"percent", 0, 100}, {"price", 1, 500}, {"amount", 1, 5000},
	{"total", 1, 5000}, {"cost", 1, 500}, {"budget", 1000, 100000}, {"salary", 20000, 150000}, {"quantity", 1, 50}, {"count", 0, 100},
	{"weight", 0, 1}, {"score", 0, 1}, {"ratio", 0, 1}, {"rating", 1, 5}, {"port", 1024, 49151}, {"hour", 0, 23}, {"dist", 1, 8000},
	{"age", 18, 80}, {"lat", -60, 70}, {"lon", -180, 180}, {"lng", -180, 180},
}

func (g *generator) number(h hint, fraction bool) float64 {
	from, to := 0.0, 1000.0
	for _, r := range ranges {
		if hasWord(h.key, r.word) {
			from, to = r.from, r.to
			break
		}
	}
	f := from + g.rnd.Float64()*(to-from)
	if !fraction {
		return math.Round(f)
	}
	return math.Round(f*100) / 100
}

func (g *generator) choose(from []string) string { return from[g.rnd.IntN(len(from))] }

// texts makes up text by a word in the name of the property. The first that fits counts.
var texts = []struct {
	word string
	make func(*generator, hint) string
}{
	{"uuid", func(g *generator, _ hint) string { return g.uuid().String() }}, {"guid", func(g *generator, _ hint) string { return g.uuid().String() }},
	{"email", func(g *generator, _ hint) string {
		return fmt.Sprintf("%s.%s%d@example.com", strings.ToLower(g.choose(firstNames)), strings.ToLower(g.choose(lastNames)), g.rnd.IntN(100))
	}},
	{"firstname", func(g *generator, _ hint) string { return g.choose(firstNames) }},
	{"lastname", func(g *generator, _ hint) string { return g.choose(lastNames) }},
	{"surname", func(g *generator, _ hint) string { return g.choose(lastNames) }},
	{"username", func(g *generator, h hint) string {
		return fmt.Sprintf("%s%d", strings.ToLower(g.choose(firstNames)), h.n)
	}},
	{"name", (*generator).name},
	{"phone", func(g *generator, _ hint) string { return fmt.Sprintf("+1 555 01%02d", g.rnd.IntN(100)) }},
	{"url", func(g *generator, h hint) string {
		return fmt.Sprintf("https://example.com/%s/%d", g.choose(words), h.n)
	}},
	{"website", func(g *generator, _ hint) string { return "https://" + g.choose(words) + ".example.com" }},
	{"city", func(g *generator, _ hint) string { return g.choose(cities) }},
	{"country", func(g *generator, _ hint) string { return g.choose(countries) }},
	{"address", func(g *generator, _ hint) string {
		return fmt.Sprintf("%d %s Street", 1+g.rnd.IntN(200), g.choose(lastNames))
	}},
	{"status", func(g *generator, _ hint) string { return g.choose([]string{"active", "pending", "closed"}) }},
	{"code", func(g *generator, h hint) string {
		return fmt.Sprintf("%c%c%d", 'A'+rune(g.rnd.IntN(26)), 'A'+rune(g.rnd.IntN(26)), 100+h.n)
	}},
	{"description", (*generator).sentence}, {"comment", (*generator).sentence}, {"note", (*generator).sentence}, {"bio", (*generator).sentence},
	{"title", func(g *generator, _ hint) string { return capital(g.choose(words)) + " " + g.choose(words) }},
}

func (g *generator) text(h hint) string {
	for _, t := range texts {
		if hasWord(h.key, t.word) {
			return t.make(g, h)
		}
	}
	return fmt.Sprintf("%s %d", g.choose(words), g.rnd.IntN(100))
}

func (g *generator) name(h hint) string {
	for _, who := range []string{"person", "user", "customer", "employee", "member", "author", "contact", "artist"} {
		if hasWord(h.label, who) {
			return g.choose(firstNames) + " " + g.choose(lastNames)
		}
	}
	return fmt.Sprintf("%s %s %d", capital(g.choose(words)), strings.ToLower(h.label), h.n)
}

func (g *generator) sentence(hint) string {
	return fmt.Sprintf("%s %s and %s %s.", capital(g.choose(words)), g.choose(words), g.choose(words), g.choose(words))
}

func capital(s string) string { return strings.ToUpper(s[:1]) + s[1:] }

var wordEnds = regexp.MustCompile(`([a-z])([A-Z])|[_.\-]+`)

// hasWord reports whether name has word in it as a word of its own, however it is
// written: unitPrice, unit_price and price have price, and storage has no age.
func hasWord(name, word string) bool {
	parts := strings.Fields(strings.ToLower(wordEnds.ReplaceAllString(name, "$1 $2")))
	for i, part := range parts {
		// firstName, first_name and firstname are all the word firstname.
		if part == word || part == word+"s" || i > 0 && parts[i-1]+part == word {
			return true
		}
	}
	return false
}

var (
	firstNames = []string{"Ada", "Ben", "Chloe", "Dev", "Elif", "Finn", "Grace", "Hugo", "Ines", "Jonas", "Kofi", "Lena", "Mateo", "Nora", "Omar", "Priya", "Quinn", "Rosa", "Sam", "Tess", "Umar", "Vera", "Wei", "Yuki", "Zoe"}
	lastNames  = []string{"Adler", "Brook", "Costa", "Diaz", "Ekman", "Fox", "Grant", "Hale", "Ito", "Jensen", "Khan", "Lind", "Moss", "Novak", "Okafor", "Park", "Quist", "Reyes", "Silva", "Tran", "Voss", "Weber", "Young"}
	cities     = []string{"Accra", "Bergen", "Cusco", "Dublin", "Essen", "Fukuoka", "Ghent", "Hanoi", "Izmir", "Jaipur", "Kyiv", "Lagos", "Malmo", "Nairobi", "Oslo", "Porto"}
	countries  = []string{"Brazil", "Canada", "Denmark", "Egypt", "Finland", "Ghana", "India", "Japan", "Kenya", "Mexico", "Norway", "Peru"}
	words      = []string{"amber", "basin", "cedar", "delta", "ember", "field", "grove", "harbor", "island", "jasper", "kettle", "lantern", "meadow", "north", "orchard", "prairie", "quarry", "river", "summit", "timber", "valley", "willow"}
)
