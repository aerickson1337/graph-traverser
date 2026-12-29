package viewer_test

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"regexp"
	"runtime"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/aerickson1337/graph-traverser/viewer"
)

// nowhere is a Gremlin endpoint that refuses at once, for what needs no graph.
const nowhere = "ws://127.0.0.1:1/gremlin"

// mounted serves v under /tools/graph/ as a program would, and the role of each
// request comes from its X-Role header.
func mounted(t *testing.T, o viewer.Options) *httptest.Server {
	t.Helper()
	v, err := viewer.New(o)
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.Handle("/tools/graph/", http.StripPrefix("/tools/graph", v))
	srv := httptest.NewServer(mux)
	t.Cleanup(func() { srv.Close(); _ = v.Close() })
	return srv
}

func byRole(r *http.Request, a viewer.Action) bool {
	switch r.Header.Get("X-Role") {
	case "admin":
		return true
	case "editor":
		return a == viewer.Edit
	}
	return false
}

func get(t *testing.T, url, role string) (int, string) {
	t.Helper()
	return do(t, http.MethodGet, url, role)
}

func do(t *testing.T, method, url, role string) (int, string) {
	t.Helper()
	req, err := http.NewRequestWithContext(t.Context(), method, url, strings.NewReader("{}"))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("X-Role", role)
	if method == http.MethodPost {
		req.Header.Set("Content-Type", "application/json")
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	body, err := io.ReadAll(res.Body)
	if err != nil {
		t.Fatal(err)
	}
	return res.StatusCode, string(body)
}

func TestOptionsAreChecked(t *testing.T) {
	if _, err := viewer.New(viewer.Options{}); err == nil {
		t.Error("no URL: no error")
	}
	if _, err := viewer.New(viewer.Options{URL: nowhere, Console: "bash"}); err == nil {
		t.Error("an unknown console: no error")
	}
}

// Under a path, the page and everything it loads are found: the UI uses only
// relative URLs.
func TestServesUnderAPath(t *testing.T) {
	srv := mounted(t, viewer.Options{URL: nowhere})
	code, page := get(t, srv.URL+"/tools/graph/", "")
	if code != http.StatusOK || !strings.Contains(page, "<!doctype html>") && !strings.Contains(page, "<!DOCTYPE html>") {
		t.Fatalf("the page: %d %.80q", code, page)
	}
	refs := regexp.MustCompile(`(?:src|href)="([^"]+)"`).FindAllStringSubmatch(page, -1)
	if len(refs) < 2 {
		t.Fatalf("the page loads %d files", len(refs))
	}
	for _, m := range refs {
		ref := m[1]
		if strings.HasPrefix(ref, "/") || strings.Contains(ref, "://") {
			t.Errorf("%s is not relative, so it misses the path", ref)
			continue
		}
		if code, _ := get(t, srv.URL+"/tools/graph/"+strings.TrimPrefix(ref, "./"), ""); code != http.StatusOK {
			t.Errorf("%s: %d", ref, code)
		}
	}
	if code, _ := get(t, srv.URL+"/tools/graph/api/info", ""); code != http.StatusOK {
		t.Errorf("api/info: %d", code)
	}
}

// Any host name: what serves the viewer checks names itself.
func TestAnyHost(t *testing.T) {
	srv := mounted(t, viewer.Options{URL: nowhere})
	req, _ := http.NewRequestWithContext(t.Context(), http.MethodGet, srv.URL+"/tools/graph/api/info", nil)
	req.Host = "graph.internal.example.com"
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	_ = res.Body.Close()
	if res.StatusCode != http.StatusOK {
		t.Errorf("status %d", res.StatusCode)
	}
}

type info struct {
	ReadOnly bool   `json:"readOnly"`
	Console  string `json:"console"`
	Import   bool   `json:"import"`
	Generate bool   `json:"generate"`
}

// What each user may do: the UI is told, and the API refuses the rest.
func TestPolicy(t *testing.T) {
	srv := mounted(t, viewer.Options{URL: nowhere, Console: viewer.ConsoleTraversals, Policy: viewer.PolicyFunc(byRole)})
	for _, c := range []struct {
		role string
		want info
	}{
		{"reader", info{ReadOnly: true, Console: "off"}},
		{"editor", info{Console: "off"}},
		{"admin", info{Console: "traversals", Import: true, Generate: true}},
	} {
		_, body := get(t, srv.URL+"/tools/graph/api/info", c.role)
		var got info
		if err := json.Unmarshal([]byte(body), &got); err != nil {
			t.Fatal(err)
		}
		if got != c.want {
			t.Errorf("%s is told %+v, want %+v", c.role, got, c.want)
		}
	}
	for path, need := range map[string]string{
		"vertex": "editor", "edge": "editor", "update": "editor", "delete": "editor",
		"import": "admin", "generate": "admin", "console": "admin",
	} {
		for _, role := range []string{"reader", "editor", "admin"} {
			code, body := do(t, http.MethodPost, srv.URL+"/tools/graph/api/"+path, role)
			allowed := role == "admin" || role == need
			if refused := code == http.StatusForbidden; refused == allowed {
				t.Errorf("%s, %s: %d %s", path, role, code, body)
			}
		}
	}
}

// ReadOnly and an off console are the ceiling: a Policy cannot raise it.
func TestPolicyOnlyTakesAway(t *testing.T) {
	srv := mounted(t, viewer.Options{URL: nowhere, ReadOnly: true, Policy: viewer.PolicyFunc(func(*http.Request, viewer.Action) bool { return true })})
	_, body := get(t, srv.URL+"/tools/graph/api/info", "")
	var got info
	if err := json.Unmarshal([]byte(body), &got); err != nil {
		t.Fatal(err)
	}
	if got != (info{ReadOnly: true, Console: "off"}) {
		t.Errorf("told %+v", got)
	}
	for _, path := range []string{"vertex", "import", "console"} {
		if code, _ := do(t, http.MethodPost, srv.URL+"/tools/graph/api/"+path, ""); code != http.StatusForbidden {
			t.Errorf("%s: %d", path, code)
		}
	}
}

// The console is off unless asked for, for every user, even one a Policy allows everything.
func TestConsoleOffByDefault(t *testing.T) {
	srv := mounted(t, viewer.Options{URL: nowhere, Policy: viewer.PolicyFunc(func(*http.Request, viewer.Action) bool { return true })})
	_, body := get(t, srv.URL+"/tools/graph/api/info", "")
	if !strings.Contains(body, `"console":"off"`) {
		t.Errorf("info: %s", body)
	}
	if code, _ := do(t, http.MethodPost, srv.URL+"/tools/graph/api/console", ""); code < 400 {
		t.Errorf("the console answered %d", code)
	}
}

// Close leaves nothing running: not the reads of the graph that a request
// started either. (That it lets held requests go is tested in internal/server,
// with a graph that answers.)
func TestCloseLeavesNothingRunning(t *testing.T) {
	before := runtime.NumGoroutine()
	v, err := viewer.New(viewer.Options{URL: nowhere})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(v)
	if code, _ := get(t, srv.URL+"/api/graph", ""); code != http.StatusServiceUnavailable {
		t.Errorf("a graph that cannot be reached: %d", code)
	}
	if err := v.Close(); err != nil {
		t.Error(err)
	}
	srv.Close()
	http.DefaultClient.CloseIdleConnections()
	deadline := time.Now().Add(5 * time.Second)
	for runtime.NumGoroutine() > before && time.Now().Before(deadline) {
		time.Sleep(20 * time.Millisecond)
	}
	if n := runtime.NumGoroutine(); n > before {
		buf := make([]byte, 1<<16)
		t.Errorf("%d goroutines before, %d after Close:\n%s", before, n, buf[:runtime.Stack(buf, true)])
	}
}

// reading tells started when the handler first reads the body: by then the
// viewer counts the request as one it is answering.
type reading struct {
	io.ReadCloser
	once    sync.Once
	started chan struct{}
}

func (r *reading) Read(p []byte) (int, error) {
	r.once.Do(func() { close(r.started) })
	return r.ReadCloser.Read(p)
}

// slow starts a request whose body is still coming, so the viewer is answering
// it until finish is called, and returns once the viewer has it.
func slow(t *testing.T, v *viewer.Viewer) (url string, finish func(), answered <-chan int) {
	t.Helper()
	started := make(chan struct{})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method == http.MethodPost {
			r.Body = &reading{ReadCloser: r.Body, started: started}
		}
		v.ServeHTTP(w, r)
	}))
	body, more := io.Pipe()
	t.Cleanup(func() { _ = more.Close(); srv.Close() }) // srv.Close waits for the request
	got := make(chan int, 1)
	go func() {
		res, err := http.Post(srv.URL+"/api/schema/read", "application/json", body)
		if err != nil {
			got <- -1
			return
		}
		_ = res.Body.Close()
		got <- res.StatusCode
	}()
	_, _ = more.Write([]byte("{"))
	select {
	case <-started:
	case <-time.After(5 * time.Second):
		t.Fatal("the request did not reach the viewer")
	}
	return srv.URL, func() { _ = more.Close() }, got
}

// Shutdown waits for the requests being answered, and refuses new ones.
func TestShutdownWaits(t *testing.T) {
	v, err := viewer.New(viewer.Options{URL: nowhere})
	if err != nil {
		t.Fatal(err)
	}
	url, finish, answered := slow(t, v)
	ended := make(chan error, 1)
	go func() { ended <- v.Shutdown(context.Background()) }()
	select {
	case err := <-ended:
		t.Fatalf("Shutdown returned %v while a request was being answered", err)
	case <-time.After(300 * time.Millisecond):
	}
	code, body := get(t, url+"/api/info", "")
	if code != http.StatusServiceUnavailable || !strings.Contains(body, `"error":`) {
		t.Errorf("a new request during Shutdown: %d %s, want 503 with an error in JSON", code, body)
	}
	finish()
	if code := <-answered; code <= 0 {
		t.Errorf("the request being answered got %d", code)
	}
	select {
	case err := <-ended:
		if err != nil {
			t.Errorf("Shutdown: %v", err)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("Shutdown did not return once the request was answered")
	}
	if err := v.Close(); err != nil { // again: nothing happens
		t.Error(err)
	}
}

// When its ctx ends, Shutdown cancels what is left, even a request waiting for
// a slow client's body, and says so.
func TestShutdownForcesAtTheDeadline(t *testing.T) {
	v, err := viewer.New(viewer.Options{URL: nowhere})
	if err != nil {
		t.Fatal(err)
	}
	_, _, answered := slow(t, v)
	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Millisecond)
	defer cancel()
	start := time.Now()
	ended := make(chan error, 1)
	go func() { ended <- v.Shutdown(ctx) }()
	select {
	case err = <-ended:
	case <-time.After(5 * time.Second):
		t.Fatal("Shutdown did not end the request it canceled")
	}
	if !errors.Is(err, context.DeadlineExceeded) {
		t.Errorf("Shutdown: %v, want context.DeadlineExceeded", err)
	}
	if d := time.Since(start); d < 150*time.Millisecond || d > 3*time.Second {
		t.Errorf("Shutdown took %v, for a deadline of 200ms", d)
	}
	select {
	case <-answered:
	case <-time.After(5 * time.Second):
		t.Fatal("the canceled request was not answered")
	}
}

// Close cancels at once what is being answered.
func TestCloseDoesNotWait(t *testing.T) {
	v, err := viewer.New(viewer.Options{URL: nowhere})
	if err != nil {
		t.Fatal(err)
	}
	_, _, _ = slow(t, v)
	closed := make(chan error, 1)
	go func() { closed <- v.Close() }()
	select {
	case err := <-closed:
		if err != nil {
			t.Error(err)
		}
	case <-time.After(3 * time.Second):
		t.Fatal("Close waited for a slow client")
	}
}

// Every action needs Edit as well: a Policy that allows all but Edit allows nothing.
func TestPolicyNeedsEdit(t *testing.T) {
	srv := mounted(t, viewer.Options{URL: nowhere, Console: viewer.ConsoleTraversals,
		Policy: viewer.PolicyFunc(func(_ *http.Request, a viewer.Action) bool { return a != viewer.Edit })})
	_, body := get(t, srv.URL+"/tools/graph/api/info", "")
	var got info
	if err := json.Unmarshal([]byte(body), &got); err != nil {
		t.Fatal(err)
	}
	if got != (info{ReadOnly: true, Console: "off"}) {
		t.Errorf("told %+v", got)
	}
	for _, path := range []string{"import", "generate", "console"} {
		if code, _ := do(t, http.MethodPost, srv.URL+"/tools/graph/api/"+path, ""); code != http.StatusForbidden {
			t.Errorf("%s: %d", path, code)
		}
	}
}

// A negative Limit or Timeout is a mistake, not "no limit".
func TestNegativeOptions(t *testing.T) {
	for _, o := range []viewer.Options{{URL: nowhere, Limit: -1}, {URL: nowhere, Timeout: -time.Second}} {
		if _, err := viewer.New(o); err == nil {
			t.Errorf("%+v was taken", o)
		}
	}
}

// A dashboard may show the viewer in a frame once it is one of FrameAncestors.
func TestFrameAncestors(t *testing.T) {
	srv := mounted(t, viewer.Options{URL: nowhere, FrameAncestors: []string{"'self'", "https://admin.example.com"}})
	res, err := http.Get(srv.URL + "/tools/graph/")
	if err != nil {
		t.Fatal(err)
	}
	_ = res.Body.Close()
	if csp := res.Header.Get("Content-Security-Policy"); !strings.Contains(csp, "frame-ancestors 'self' https://admin.example.com;") {
		t.Errorf("CSP: %s", csp)
	}
	if _, err := viewer.New(viewer.Options{URL: nowhere, FrameAncestors: []string{"https://a.example; script-src *"}}); err == nil {
		t.Error("a source with ; was taken")
	}
}

// Caption is the program's -caption, and a wrong one is an error from New.
func TestCaption(t *testing.T) {
	srv := mounted(t, viewer.Options{URL: nowhere, Caption: "name,airport=code"})
	_, body := get(t, srv.URL+"/tools/graph/api/info", "")
	if !strings.Contains(body, `"caption":{"keys":["name"],"byLabel":{"airport":"code"}}`) {
		t.Errorf("info: %s", body)
	}
	if _, err := viewer.New(viewer.Options{URL: nowhere, Caption: "=code"}); err == nil {
		t.Error("a wrong caption was taken")
	}
}

// What goes wrong goes to Logger, not to the program's default logger. The
// version shown is the one of the module built in.
func TestLoggerAndVersion(t *testing.T) {
	var buf bytes.Buffer
	srv := mounted(t, viewer.Options{URL: nowhere, Logger: slog.New(slog.NewTextHandler(&buf, nil))})
	if code, _ := get(t, srv.URL+"/tools/graph/api/graph", ""); code != http.StatusServiceUnavailable {
		t.Errorf("a graph that cannot be reached: %d", code)
	}
	if !strings.Contains(buf.String(), "unreachable") {
		t.Errorf("logged %q", buf.String())
	}
	_, body := get(t, srv.URL+"/tools/graph/api/info", "")
	if !strings.Contains(body, `"version":"(devel)"`) {
		t.Errorf("info: %s", body)
	}
}

// Views are the program's -views: what New is given is what a page can choose from.
func TestViews(t *testing.T) {
	srv := mounted(t, viewer.Options{URL: nowhere, Views: []viewer.View{
		{Name: "Recent", Start: []string{"g.V()"}, Time: "at", Ranges: []string{"7d"}, Edges: "both()"}, {Name: "All", Whole: true},
	}})
	if _, body := get(t, srv.URL+"/tools/graph/api/info", ""); !strings.Contains(body, `"views":[{"name":"Recent","start":["g.V()"],"time":"at","ranges":["7d"],"edges":"both()"},{"name":"All","whole":true}]`) {
		t.Errorf("views: %s", body)
	}
	if _, err := viewer.New(viewer.Options{URL: nowhere, Views: []viewer.View{{Name: "Recent"}}}); err == nil || !strings.HasPrefix(err.Error(), `viewer: Options.Views: view "Recent": start is missing`) {
		t.Errorf("a view without a start: %v", err)
	}
}

// Show and Hide reach the server, and a mistake in them is found at the start.
func TestTheme(t *testing.T) {
	srv := mounted(t, viewer.Options{URL: nowhere, Theme: viewer.Theme{Dark: viewer.Colors{Accent: "#f47230"}, Labels: map[string]string{"order": "#4c9bf5"}}})
	if _, body := get(t, srv.URL+"/tools/graph/", ""); !strings.Contains(body, `data-only="dark"`) || !strings.Contains(body, "--accent:#f47230;") {
		t.Errorf("the page has no theme: %.600s", body)
	}
	if _, body := get(t, srv.URL+"/tools/graph/api/info", ""); !strings.Contains(body, `"colors":{"order":"#4c9bf5"}`) {
		t.Errorf("info: %s", body)
	}
	if _, err := viewer.New(viewer.Options{URL: nowhere, Theme: viewer.Theme{Light: viewer.Colors{Text: "#ffffff"}}}); err == nil || !strings.HasPrefix(err.Error(), "viewer: Options.Theme: the light colors") {
		t.Errorf("white on white: %v", err)
	}
}

func TestTitle(t *testing.T) {
	logo := []byte(`<svg xmlns="http://www.w3.org/2000/svg"/>`)
	srv := mounted(t, viewer.Options{URL: nowhere, Title: "Ripple", Logo: logo})
	if _, body := get(t, srv.URL+"/tools/graph/", ""); !strings.Contains(body, "<title>Ripple</title>") || !strings.Contains(body, `<img src="data:image/svg+xml;base64,`) {
		t.Errorf("the page has no title: %.600s", body)
	}
	if _, err := viewer.New(viewer.Options{URL: nowhere, Logo: logo}); err == nil || !strings.HasPrefix(err.Error(), "viewer: Options.Logo: ") {
		t.Errorf("a logo alone: %v", err)
	}
}

func TestParts(t *testing.T) {
	srv := mounted(t, viewer.Options{URL: nowhere, ReadOnly: true, Show: []viewer.Part{viewer.PartExport}, Hide: []viewer.Part{viewer.PartSchema}})
	_, body := get(t, srv.URL+"/tools/graph/api/info", "")
	if !strings.Contains(body, `"hidden":["schema","address"]`) || strings.Contains(body, "127.0.0.1") {
		t.Errorf("info: %s", body)
	}
	if _, err := viewer.New(viewer.Options{URL: nowhere, Hide: []viewer.Part{"menu"}}); err == nil || !strings.Contains(err.Error(), "Options.Hide") {
		t.Errorf("an unknown part: %v", err)
	}
}
