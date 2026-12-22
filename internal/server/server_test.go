package server

import (
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/gremlin"
)

func handler(cfg Config) http.Handler {
	cfg.Assets = fstest.MapFS{"index.html": {Data: []byte("hi")}}
	cfg.Limit = 10
	return newHandler(cfg)
}

// newHandler is the viewer with cfg's assets. Nothing listens on its database's
// port, so a request that gets through to it answers 503.
func newHandler(cfg Config) http.Handler {
	h, err := New(gremlin.New(gremlin.Config{URL: "ws://127.0.0.1:1/gremlin", TraversalSource: "g", Timeout: time.Second}), cfg)
	if err != nil {
		panic(err)
	}
	return h
}

// do sends a GET, or a POST if there is a body.
func do(h http.Handler, host, path, body string, header ...string) int {
	method := http.MethodPost
	if body == "" {
		method = http.MethodGet
	}
	r := httptest.NewRequest(method, path, strings.NewReader(body))
	r.Host = host
	for i := 0; i < len(header); i += 2 {
		r.Header.Set(header[i], header[i+1])
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, r)
	return w.Code
}

func TestHosts(t *testing.T) {
	h := handler(Config{AllowedHosts: []string{"graph.example.com"}})
	for host, want := range map[string]int{
		"localhost:8183": 200, "127.0.0.1:8183": 200, "[::1]:8183": 200, "graph-traverser:8183": 200,
		"192.168.1.5:8183": 200, "graph.example.com": 200, "GRAPH.example.com:443": 200,
		"evil.example": 403, "evil.example:8183": 403, "localhost.evil.example": 403, "": 403,
	} {
		if got := do(h, host, "/", ""); got != want {
			t.Errorf("host %q: got %d, want %d", host, got, want)
		}
	}
}

// No page may show the viewer in a frame, unless it is one of FrameAncestors.
func TestFrameAncestors(t *testing.T) {
	csp := func(h http.Handler) string {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "http://localhost/", nil))
		return w.Header().Get("Content-Security-Policy")
	}
	if got := csp(handler(Config{})); !strings.Contains(got, "frame-ancestors 'none';") {
		t.Errorf("by default: %s", got)
	}
	got := csp(handler(Config{FrameAncestors: []string{"'self'", "https://admin.example.com"}}))
	if !strings.Contains(got, "frame-ancestors 'self' https://admin.example.com;") || !strings.Contains(got, "default-src 'self';") {
		t.Errorf("with two: %s", got)
	}
	for _, bad := range []string{"", "https://a.example; script-src *", "https://a.example https://b.example", "'unsafe-inline'", "a,b"} {
		if err := CheckFrameAncestors([]string{bad}); err == nil {
			t.Errorf("%q was taken", bad)
		}
	}
}

func TestOtherSitesCannotWrite(t *testing.T) {
	h := handler(Config{})
	q := `{"query":"g.V().drop()"}`
	if got := do(h, "localhost:8183", "/api/console", q, "Sec-Fetch-Site", "cross-site"); got != 403 {
		t.Errorf("cross-site request: %d", got)
	}
	if got := do(h, "localhost:8183", "/api/console", q, "Origin", "https://evil.example"); got != 403 {
		t.Errorf("foreign origin: %d", got)
	}
	if got := do(h, "localhost:8183", "/api/console", q, "Sec-Fetch-Site", "same-origin"); got != 503 {
		t.Errorf("own page: %d", got)
	}
}

func TestReadOnly(t *testing.T) {
	h := handler(Config{ReadOnly: true})
	for _, path := range []string{"vertex", "edge", "update", "delete", "import", "generate", "console"} {
		if got := do(h, "localhost", "/api/"+path, "{}"); got != 403 {
			t.Errorf("%s: %d", path, got)
		}
	}
	if got := do(h, "localhost", "/api/graph", ""); got != 503 {
		t.Errorf("reading: %d", got)
	}
}

func TestConsoleOff(t *testing.T) {
	h := handler(Config{Console: ConsoleOff})
	if got := do(h, "localhost", "/api/console", `{"query":"g.V()"}`); got != 403 {
		t.Errorf("the console ran: %d", got)
	}
	if got := do(h, "localhost", "/api/vertex", `{"label":"x"}`); got != 503 {
		t.Errorf("a change: %d", got)
	}
}

// Every failure under /api/ is JSON, also those that no endpoint of ours answers.
func TestFailuresAreJSON(t *testing.T) {
	h := handler(Config{})
	for _, c := range []struct {
		method, path string
		header       []string
		code         int
		allow        string
	}{
		{"GET", "/api/nope", nil, 404, ""},
		{"POST", "/api/nope", nil, 404, ""},
		{"GET", "/api/search", nil, 405, "POST"},
		{"POST", "/api/info", nil, 405, "GET"},
		{"DELETE", "/api/vertex", nil, 405, "POST"},
		{"POST", "/api/vertex", []string{"Sec-Fetch-Site", "cross-site"}, 403, ""},
	} {
		r := httptest.NewRequest(c.method, c.path, http.NoBody)
		r.Host = "localhost"
		if c.header != nil {
			r.Header.Set(c.header[0], c.header[1])
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		var body Failure
		if err := json.Unmarshal(w.Body.Bytes(), &body); err != nil || body.Error == "" || w.Code != c.code || w.Header().Get("Allow") != c.allow || w.Header().Get("Content-Type") != "application/json" {
			t.Errorf("%s %s: %d %v %q", c.method, c.path, w.Code, w.Header(), w.Body)
		}
	}
	if got := do(h, "localhost", "/nope", ""); got != 404 {
		t.Errorf("a path of the UI: %d", got)
	}
}

func TestStatusOfFailures(t *testing.T) {
	s := &server{Config: Config{Logger: slog.New(slog.DiscardHandler)}}
	for want, err := range map[int]error{
		503: gremlin.ErrBusy, 504: fmt.Errorf("%w after 35s", gremlin.ErrTimeout), 422: errors.New("no such step"), 404: gremlin.ErrNotFound,
	} {
		w := httptest.NewRecorder()
		if s.reply(w, nil, err); w.Code != want {
			t.Errorf("%v: %d, not %d", err, w.Code, want)
		}
	}
}

func TestBadRequests(t *testing.T) {
	h := handler(Config{})
	for path, in := range map[string]string{
		"vertex":      `{"label":" "}`,
		"edge":        `{"label":"x"}`,
		"update":      `{"kind":"vertex"}`,
		"delete":      `{"vertices":[null]}`,
		"console":     `{"query":" "}`,
		"import":      `nope`,
		"schema/read": `{"format":"other"}`,
		"generate":    `{"schema":{"format":"graph-traverser/schema","version":1,"vertices":[]}}`,
		"subgraph":    `{"nope":1}`,
	} {
		if got := do(h, "localhost", "/api/"+path, in); got != 400 {
			t.Errorf("%s: %d", path, got)
		}
	}
}
