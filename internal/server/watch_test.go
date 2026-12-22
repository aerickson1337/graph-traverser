package server

import (
	"bytes"
	"compress/gzip"
	"context"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"
)

// graphs is a stand-in for the database: a value that tests change, and a count of reads.
type graphs struct {
	mu    sync.Mutex
	value string
	err   error
	reads atomic.Int32
	slow  time.Duration
	panic bool
	hold  bool // each read waits until it is canceled
}

func (g *graphs) set(v string, err error) {
	g.mu.Lock()
	g.value, g.err = v, err
	g.mu.Unlock()
}

func (g *graphs) load(ctx context.Context) (any, error) {
	g.reads.Add(1)
	if g.hold {
		<-ctx.Done()
		return nil, ctx.Err()
	}
	time.Sleep(g.slow)
	g.mu.Lock()
	defer g.mu.Unlock()
	if g.panic {
		panic("the driver broke")
	}
	return g.value, g.err
}

func watching(g *graphs, every time.Duration) *watcher {
	w := newWatcher(g.load)
	w.every, w.idle = every, 10*every
	return w
}

func TestWatcherReadsOnceForAll(t *testing.T) {
	g := &graphs{value: "a", slow: 20 * time.Millisecond}
	w := watching(g, time.Hour)
	var wg sync.WaitGroup
	for range 20 {
		wg.Go(func() {
			if r, err := w.fresh(t.Context()); err != nil || string(r.body) != "\"a\"\n" {
				t.Errorf("got %v, %v", r, err)
			}
		})
	}
	wg.Wait()
	if n := g.reads.Load(); n != 1 {
		t.Errorf("%d reads for 20 at once", n)
	}
}

func TestWatcherSeesOwnWrites(t *testing.T) {
	g := &graphs{value: "a"}
	w := watching(g, time.Hour) // so only a write can make it read again
	first, err := w.fresh(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	g.set("b", nil)
	if again, _ := w.fresh(t.Context()); again != first {
		t.Error("read again without a write")
	}
	w.wrote()
	if after, _ := w.fresh(t.Context()); after == nil || string(after.body) != "\"b\"\n" {
		t.Errorf("after a write: %v", after)
	}
}

func TestWatcherHoldsUntilAChange(t *testing.T) {
	g := &graphs{value: "a"}
	w := watching(g, 10*time.Millisecond)
	first, err := w.fresh(t.Context())
	if err != nil {
		t.Fatal(err)
	}

	start := time.Now()
	same, err := w.changed(t.Context(), first.etag, 100*time.Millisecond)
	if err != nil || same.etag != first.etag || time.Since(start) < 100*time.Millisecond {
		t.Errorf("no change: %v after %v, %v", same, time.Since(start), err)
	}

	time.AfterFunc(50*time.Millisecond, func() { g.set("b", nil) })
	start = time.Now()
	next, err := w.changed(t.Context(), first.etag, time.Minute)
	if err != nil || string(next.body) != "\"b\"\n" || time.Since(start) > 5*time.Second {
		t.Errorf("a change: %v after %v, %v", next, time.Since(start), err)
	}

	if now, _ := w.changed(t.Context(), "\"other\"", time.Minute); now.etag != next.etag {
		t.Error("another ETag was held")
	}

	g.set("b", errors.New("down"))
	if down, _ := w.changed(t.Context(), next.etag, time.Minute); down.err == nil {
		t.Error("a failed read was held")
	}

	g.set("b", nil)
	w.wrote() // so the next reading is a good one
	if _, err := w.fresh(t.Context()); err != nil {
		t.Fatal(err)
	}
	ctx, cancel := context.WithCancel(t.Context())
	time.AfterFunc(20*time.Millisecond, cancel)
	if _, err := w.changed(ctx, next.etag, time.Minute); !errors.Is(err, context.Canceled) {
		t.Errorf("a request that went away: %v", err)
	}
}

func TestWatcherStopsWhenNoOneAsks(t *testing.T) {
	g := &graphs{value: "a"}
	w := watching(g, 5*time.Millisecond)
	if _, err := w.fresh(t.Context()); err != nil {
		t.Fatal(err)
	}
	time.Sleep(200 * time.Millisecond) // idle after 50ms
	w.mu.Lock()
	running := w.running
	w.mu.Unlock()
	n := g.reads.Load()
	time.Sleep(50 * time.Millisecond)
	if running || g.reads.Load() != n {
		t.Errorf("still reading: running %v, %d then %d reads", running, n, g.reads.Load())
	}
	if _, err := w.fresh(t.Context()); err != nil || g.reads.Load() == n {
		t.Errorf("did not start again: %v", err)
	}
}

func TestWatcherWaitsForASlowGraph(t *testing.T) {
	g := &graphs{value: "a", slow: 30 * time.Millisecond}
	w := watching(g, 10*time.Millisecond) // each read takes longer than the interval
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	for range 3 {
		if _, err := w.fresh(ctx); err != nil {
			t.Fatal(err)
		}
	}
}

func TestWatcherCountsFreshFromTheEndOfARead(t *testing.T) {
	g := &graphs{value: "a", slow: 90 * time.Millisecond}
	w := watching(g, 100*time.Millisecond) // a read takes most of the interval
	if _, err := w.fresh(t.Context()); err != nil {
		t.Fatal(err)
	}
	time.Sleep(20 * time.Millisecond)
	start := time.Now()
	if _, err := w.fresh(t.Context()); err != nil {
		t.Fatal(err)
	}
	if n := g.reads.Load(); n != 1 || time.Since(start) > 50*time.Millisecond {
		t.Errorf("%d reads, %v: a reading that just finished is fresh", n, time.Since(start))
	}
}

func TestETagMatches(t *testing.T) {
	for header, want := range map[string]bool{
		`"x"`:       true,
		`W/"x"`:     true,
		`"a", "x"`:  true,
		`"a",W/"x"`: true,
		`*`:         true,
		`"y"`:       false,
		`"a", "b"`:  false,
		``:          false,
	} {
		if got := etagMatches(header, `"x"`); got != want {
			t.Errorf("%q: %v", header, got)
		}
	}
}

func TestWatcherHoldsWeakAndListedETags(t *testing.T) {
	g := &graphs{value: "a"}
	w := watching(g, 10*time.Millisecond)
	r, err := w.fresh(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	for _, header := range []string{"W/" + r.etag, `"other", ` + r.etag} {
		start := time.Now()
		if got, err := w.changed(t.Context(), header, 60*time.Millisecond); err != nil || got.etag != r.etag || time.Since(start) < 60*time.Millisecond {
			t.Errorf("%s: answered after %v", header, time.Since(start))
		}
	}
}

func TestWatcherLetsGoAtShutdown(t *testing.T) {
	g := &graphs{value: "a"}
	w := watching(g, 10*time.Millisecond)
	r, err := w.fresh(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	time.AfterFunc(30*time.Millisecond, w.letGo)
	start := time.Now()
	if got, err := w.changed(t.Context(), r.etag, time.Minute); err != nil || got.etag != r.etag || time.Since(start) > 5*time.Second {
		t.Errorf("held for %v: %v", time.Since(start), err)
	}
	w.letGo() // twice is fine
	start = time.Now()
	if _, err := w.changed(t.Context(), r.etag, time.Minute); err != nil || time.Since(start) > time.Second {
		t.Errorf("held after shutdown for %v", time.Since(start))
	}
}

// After letGo no read starts, so a request that needs a fresh one gets what
// there is, or errStopped, and is not left waiting for a read that never comes.
func TestWatcherFreshAfterLetGo(t *testing.T) {
	ctx, cancel := context.WithTimeout(t.Context(), 2*time.Second) // fail, not hang
	defer cancel()
	w := watching(&graphs{value: "a"}, time.Hour)
	w.letGo()
	if r, err := w.fresh(ctx); !errors.Is(err, errStopped) {
		t.Errorf("no reading yet: %v, %v", r, err)
	}
	w = watching(&graphs{value: "a"}, 10*time.Millisecond)
	if _, err := w.fresh(ctx); err != nil {
		t.Fatal(err)
	}
	w.letGo()
	w.wait()
	time.Sleep(30 * time.Millisecond) // the last reading is stale now
	if r, err := w.fresh(ctx); err != nil || r == nil {
		t.Errorf("a stale reading: %v, %v", r, err)
	}
}

// letGo cancels the read under way, so that wait returns and the database can close.
func TestWatcherLetGoCancelsTheRead(t *testing.T) {
	g := &graphs{hold: true}
	w := watching(g, time.Hour)
	got := make(chan error, 1)
	go func() { _, err := w.fresh(context.Background()); got <- err }()
	for g.reads.Load() == 0 {
		time.Sleep(time.Millisecond)
	}
	w.letGo()
	waited := make(chan struct{})
	go func() { w.wait(); close(waited) }()
	select {
	case <-waited:
	case <-time.After(2 * time.Second):
		t.Fatal("wait did not return: the read went on")
	}
	select {
	case err := <-got:
		if !errors.Is(err, errStopped) {
			t.Errorf("the request got %v", err)
		}
	case <-time.After(2 * time.Second):
		t.Fatal("the request was not answered")
	}
}

func TestWatcherHoldsNoLongerThanWaitForASlowGraph(t *testing.T) {
	g := &graphs{value: "a"}
	w := watching(g, time.Hour)
	r, err := w.fresh(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	g.slow = 500 * time.Millisecond
	w.wrote()                                                      // so a new read is needed, which takes long
	ctx, cancel := context.WithTimeout(t.Context(), 2*time.Second) // fail, not hang
	defer cancel()
	start := time.Now()
	got, err := w.changed(ctx, r.etag, 50*time.Millisecond)
	if err != nil || got != r || time.Since(start) > 300*time.Millisecond {
		t.Errorf("answered %v after %v, %v", got, time.Since(start), err)
	}
}

func TestWatcherSurvivesAPanic(t *testing.T) {
	g := &graphs{value: "a", panic: true}
	w := watching(g, time.Hour)
	r, err := w.fresh(t.Context())
	if err != nil || r.err == nil {
		t.Fatalf("a panic in a read: %v, %v", r, err)
	}
	g.mu.Lock()
	g.panic = false
	g.mu.Unlock()
	w.wrote()
	if r, err = w.fresh(t.Context()); err != nil || r.err != nil {
		t.Errorf("after a panic: %v, %v", r, err)
	}
}

func TestNotingCountsAWriteOnce(t *testing.T) {
	for name, answer := range map[string]func(http.ResponseWriter){
		"header and body": func(w http.ResponseWriter) {
			w.WriteHeader(http.StatusCreated)
			_, _ = w.Write([]byte("{}"))
			_, _ = w.Write([]byte("\n"))
		},
		"refused": func(w http.ResponseWriter) { w.WriteHeader(http.StatusConflict) },
		"nothing": func(http.ResponseWriter) {},
	} {
		s := &server{watch: newWatcher(nil)}
		h := s.writes(ActionEdit, func(w http.ResponseWriter, _ *http.Request) { answer(w) })
		h(httptest.NewRecorder(), httptest.NewRequest(http.MethodPost, "/", nil))
		if got := s.watch.writes; got != 1 {
			t.Errorf("%s: %d writes noted", name, got)
		}
	}
}

// A browser gets the graph gzipped, with a weak ETag that still holds a request
// until the graph changes; a client that does not take gzip gets it plain.
func TestSendUnlessKnown(t *testing.T) {
	s := &server{}
	send := func(text, known string, header ...string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodPost, "/api/subgraph", nil)
		if len(header) == 2 {
			r.Header.Set(header[0], header[1])
		}
		rec := httptest.NewRecorder()
		s.sendUnlessKnown(rec, r, map[string]string{"text": strings.Repeat(text, 2000)}, known)
		return rec
	}
	plain := send("a vertex ", "")
	zipped := send("a vertex ", "", "Accept-Encoding", "gzip")
	if plain.Code != 200 || plain.Header().Get("Content-Encoding") != "" || zipped.Code != 200 || zipped.Header().Get("Content-Encoding") != "gzip" {
		t.Fatalf("plain: %d %v, gzip: %d %v", plain.Code, plain.Header(), zipped.Code, zipped.Header())
	}
	z, err := gzip.NewReader(zipped.Body)
	if err != nil {
		t.Fatal(err)
	}
	if body, err := io.ReadAll(z); err != nil || !bytes.Equal(body, plain.Body.Bytes()) {
		t.Fatalf("gunzipped body differs from the plain one (%v)", err)
	}
	for _, known := range []string{plain.Header().Get("ETag"), zipped.Header().Get("ETag")} {
		if same := send("a vertex ", known, "Accept-Encoding", "gzip"); same.Code != http.StatusNoContent || same.Body.Len() != 0 {
			t.Errorf("known %s: %d with %d bytes, want an empty 204", known, same.Code, same.Body.Len())
		}
		if other := send("an edge ", known); other.Code != 200 || other.Body.Len() == 0 {
			t.Errorf("another graph, known %s: %d with %d bytes", known, other.Code, other.Body.Len())
		}
	}
}

func TestLoadGzips(t *testing.T) {
	big := map[string]string{"text": strings.Repeat("a vertex, and then another vertex ", 2000)}
	w := newWatcher(func(context.Context) (any, error) { return big, nil })
	t.Cleanup(func() { w.letGo(); w.wait() })
	s := &server{watch: w}
	get := func(header ...string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(http.MethodGet, "/api/graph", nil)
		for i := 0; i < len(header); i += 2 {
			r.Header.Set(header[i], header[i+1])
		}
		rec := httptest.NewRecorder()
		s.load(rec, r)
		return rec
	}

	plain := get()
	if plain.Code != 200 || plain.Header().Get("Content-Encoding") != "" || strings.HasPrefix(plain.Header().Get("ETag"), "W/") {
		t.Fatalf("plain: %d %v", plain.Code, plain.Header())
	}
	zipped := get("Accept-Encoding", "gzip, deflate")
	if zipped.Code != 200 || zipped.Header().Get("Content-Encoding") != "gzip" || zipped.Header().Get("Vary") != "Accept-Encoding" {
		t.Fatalf("gzip: %d %v", zipped.Code, zipped.Header())
	}
	if want := "W/" + plain.Header().Get("ETag"); zipped.Header().Get("ETag") != want {
		t.Fatalf("gzip ETag %q, want %q", zipped.Header().Get("ETag"), want)
	}
	if size := zipped.Body.Len(); size == 0 || size > plain.Body.Len()/10 {
		t.Fatalf("gzip body is %d bytes, plain %d", size, plain.Body.Len())
	}
	z, err := gzip.NewReader(zipped.Body)
	if err != nil {
		t.Fatal(err)
	}
	body, err := io.ReadAll(z)
	if err != nil || !bytes.Equal(body, plain.Body.Bytes()) {
		t.Fatalf("gunzipped body differs from the plain one (%v)", err)
	}
	if again := get("Accept-Encoding", "gzip", "If-None-Match", zipped.Header().Get("ETag")); again.Code != http.StatusNotModified {
		t.Fatalf("the weak ETag sent back: %d, want 304", again.Code)
	}
	held := httptest.NewRequest(http.MethodGet, "/api/graph?wait=1", nil)
	held.Header.Set("If-None-Match", zipped.Header().Get("ETag"))
	start := time.Now()
	rec := httptest.NewRecorder()
	s.load(rec, held)
	if time.Since(start) < 900*time.Millisecond {
		t.Fatalf("a request with the weak ETag of the same graph came back at once (%d)", rec.Code)
	}
}
