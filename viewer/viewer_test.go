package viewer_test

import (
	"bytes"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"regexp"
	"runtime"
	"strings"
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
	t.Cleanup(func() { srv.Close(); v.Close() })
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

// The console is off unless asked for, for every user.
func TestConsoleOffByDefault(t *testing.T) {
	srv := mounted(t, viewer.Options{URL: nowhere})
	_, body := get(t, srv.URL+"/tools/graph/api/info", "")
	if !strings.Contains(body, `"console":"off"`) {
		t.Errorf("info: %s", body)
	}
	if code, _ := do(t, http.MethodPost, srv.URL+"/tools/graph/api/console", ""); code < 400 {
		t.Errorf("the console answered %d", code)
	}
}

// Close lets go of the held requests, and leaves nothing running.
func TestClose(t *testing.T) {
	before := runtime.NumGoroutine()
	v, err := viewer.New(viewer.Options{URL: nowhere})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(v)
	// A request that waits for a change, as the browser's does.
	held := make(chan int, 1)
	go func() {
		res, err := http.Get(srv.URL + "/api/graph?wait=25")
		if err != nil {
			held <- -1
			return
		}
		_ = res.Body.Close()
		held <- res.StatusCode
	}()
	time.Sleep(200 * time.Millisecond)
	start := time.Now()
	v.Close()
	select {
	case <-held:
		if d := time.Since(start); d > 2*time.Second {
			t.Errorf("the held request took %v to end", d)
		}
	case <-time.After(5 * time.Second):
		t.Fatal("Close did not let the held request go")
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

// Close waits for the requests being answered, and refuses new ones.
func TestCloseWaits(t *testing.T) {
	v, err := viewer.New(viewer.Options{URL: nowhere})
	if err != nil {
		t.Fatal(err)
	}
	srv := httptest.NewServer(v)
	defer srv.Close()
	// A request whose body is still coming: the viewer is answering it.
	body, more := io.Pipe()
	defer more.Close() // before srv.Close, which waits for this request
	answered := make(chan int, 1)
	go func() {
		res, err := http.Post(srv.URL+"/api/schema/read", "application/json", body)
		if err != nil {
			answered <- -1
			return
		}
		_ = res.Body.Close()
		answered <- res.StatusCode
	}()
	_, _ = more.Write([]byte("{"))
	time.Sleep(200 * time.Millisecond)
	closed := make(chan struct{})
	go func() { v.Close(); close(closed) }()
	select {
	case <-closed:
		t.Fatal("Close returned while a request was being answered")
	case <-time.After(300 * time.Millisecond):
	}
	if code, _ := get(t, srv.URL+"/api/info", ""); code != http.StatusServiceUnavailable {
		t.Errorf("a new request during Close: %d, want 503", code)
	}
	_ = more.Close()
	if code := <-answered; code <= 0 {
		t.Errorf("the request being answered got %d", code)
	}
	select {
	case <-closed:
	case <-time.After(5 * time.Second):
		t.Fatal("Close did not return once the request was answered")
	}
	v.Close() // again: nothing happens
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
