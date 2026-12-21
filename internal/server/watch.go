package server

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"strconv"
	"strings"
	"sync"
	"time"
)

// How the graph is watched for the browsers that show it.
const (
	watchEvery = 3 * time.Second  // between reads, while someone watches
	watchIdle  = time.Minute      // no one asked for this long: stop reading
	maxWait    = 30 * time.Second // the longest a request is held for a change
)

// errStopped answers a request that needs a read of the graph after letGo.
var errStopped = errors.New("the viewer is shutting down")

// A read of the graph, as it is sent.
type reading struct {
	body          []byte
	etag          string
	err           error
	started, done time.Time
	seq           uint64 // the write count when the read started

	zipOnce sync.Once
	zipped  []byte // body gzipped, made the first time a browser asks for it; nil if it would not be smaller
}

// gzipped is body, gzipped once for every browser that asks. The default level
// does a large graph in tens of milliseconds and makes it about a tenth the size.
func (r *reading) gzipped() []byte {
	r.zipOnce.Do(func() {
		if z, err := gzipAt(r.body, gzip.DefaultCompression); err == nil {
			r.zipped = z
		}
	})
	return r.zipped
}

// encoded is the body to send for req, with its ETag and Content-Encoding.
// Gzipped, it is the same graph in other bytes: a weak ETag, which etagMatches
// still takes for ours. A 304 needs no body, so nothing is compressed for it.
func (r *reading) encoded(req *http.Request) (body []byte, etag, encoding string) {
	if acceptsGzip(req) && !etagMatches(req.Header.Get("If-None-Match"), r.etag) {
		if z := r.gzipped(); z != nil {
			return z, "W/" + r.etag, "gzip"
		}
	}
	return r.body, r.etag, ""
}

// watcher reads the graph for all the browsers at once: one read every
// watchEvery, and none when no one has asked for a while. A browser that holds
// a request open with the ETag it has gets the next reading that differs.
type watcher struct {
	load        func(context.Context) (any, error)
	every, idle time.Duration

	mu      sync.Mutex
	last    *reading
	loading *reading      // the read under way, if one is
	read    chan struct{} // closed after each read, then made again
	poke    chan struct{}
	stop    chan struct{} // closed when the server shuts down: held requests are answered
	asked   time.Time
	running bool
	writes  uint64         // writes of ours that have answered
	runs    sync.WaitGroup // the goroutine that reads, while there is one
}

func newWatcher(load func(context.Context) (any, error)) *watcher {
	return &watcher{load: load, every: watchEvery, idle: watchIdle, read: make(chan struct{}), poke: make(chan struct{}, 1), stop: make(chan struct{})}
}

// letGo answers every held request with what it has, and holds none from now on.
func (w *watcher) letGo() {
	w.mu.Lock()
	defer w.mu.Unlock()
	select {
	case <-w.stop:
	default:
		close(w.stop)
	}
}

// wait waits for the goroutine that reads the graph to end. After letGo it
// ends at once, canceling the read under way, and no other starts.
func (w *watcher) wait() { w.runs.Wait() }

// stopped says whether letGo was called.
func (w *watcher) stopped() bool {
	select {
	case <-w.stop:
		return true
	default:
		return false
	}
}

// wrote is told about each write of ours. The next fresh() waits for a read
// that started after it, so the writer sees what it wrote.
func (w *watcher) wrote() {
	w.mu.Lock()
	w.writes++
	w.mu.Unlock()
	w.wake()
}

func (w *watcher) wake() {
	select {
	case w.poke <- struct{}{}:
	default:
	}
}

// ask notes that someone watches, starts the reads if they had stopped, and
// returns the latest reading and what closes when the next one is there.
func (w *watcher) ask(ctx context.Context) (last *reading, read <-chan struct{}, writes uint64) {
	w.mu.Lock()
	defer w.mu.Unlock()
	w.asked = time.Now()
	if !w.running && !w.stopped() {
		w.running = true
		w.runs.Add(1)                                   // under w.mu, so never after letGo and so never during wait
		go w.run(context.WithoutCancel(ctx), w.begin()) // the reads go on after this request
	}
	return w.last, w.read, w.writes
}

// begin notes a read that is about to start. w.mu must be held.
func (w *watcher) begin() *reading {
	w.loading = &reading{seq: w.writes, started: time.Now()}
	return w.loading
}

// soon has a read begin now, unless one that saw every write is under way.
func (w *watcher) soon() {
	w.mu.Lock()
	under := w.loading != nil && w.loading.seq >= w.writes
	w.mu.Unlock()
	if !under {
		w.wake()
	}
}

func (w *watcher) run(ctx context.Context, r *reading) {
	defer w.runs.Done()
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	go func() { // letGo cancels the read under way
		select {
		case <-w.stop:
			cancel()
		case <-ctx.Done():
		}
	}()
	for {
		w.take(ctx, r)
		if r.err != nil && w.stopped() {
			r.err = errStopped // not the canceled read's own error
		}
		w.mu.Lock()
		w.last, w.loading = r, nil
		close(w.read)
		w.read = make(chan struct{})
		if time.Since(w.asked) > w.idle {
			w.running = false
			w.mu.Unlock()
			return
		}
		w.mu.Unlock()
		select {
		case <-time.After(w.every):
		case <-w.poke:
		case <-w.stop: // let go: no one is served from now on
			w.mu.Lock()
			w.running = false
			w.mu.Unlock()
			return
		}
		w.mu.Lock()
		r = w.begin()
		w.mu.Unlock()
	}
}

// take reads the graph into r. The database gives up by itself; a panic in a
// read becomes its error, as it would in a request, and not the end of the program.
func (w *watcher) take(ctx context.Context, r *reading) {
	defer func() {
		if p := recover(); p != nil {
			r.body, r.etag, r.err = nil, "", fmt.Errorf("reading the graph failed: %v", p)
		}
		r.done = time.Now()
	}()
	v, err := w.load(ctx)
	if r.err = err; err == nil {
		r.body, r.etag, r.err = tagged(v)
	}
}

// fresh returns a reading that saw every write of ours, and that finished less
// than one interval ago or began after the call did.
func (w *watcher) fresh(ctx context.Context) (*reading, error) {
	called := time.Now()
	for {
		last, read, writes := w.ask(ctx)
		if last != nil && last.seq >= writes && (time.Since(last.done) < w.every || !last.started.Before(called)) {
			return last, nil
		}
		w.soon()
		select {
		case <-read:
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-w.stop: // no read may come: run has ended, or will not start
			if last != nil {
				return last, nil
			}
			return nil, errStopped
		}
	}
}

// changed returns the first fresh reading that If-None-Match does not match,
// or the latest one once wait has passed or the server shuts down.
func (w *watcher) changed(ctx context.Context, ifNoneMatch string, wait time.Duration) (*reading, error) {
	held, cancel := context.WithTimeout(ctx, wait)
	defer cancel()
	if last, err := w.freshWithin(ctx, held); last == nil || err != nil {
		return last, err
	}
	for {
		last, read, writes := w.ask(ctx)
		if last.seq >= writes && (last.err != nil || !etagMatches(ifNoneMatch, last.etag)) {
			return last, nil
		}
		select {
		case <-read:
		case <-held.Done():
			return last, ctx.Err() // nil if only wait has passed
		case <-w.stop:
			return last, nil
		}
	}
}

// freshWithin is fresh, until held ends: then the latest reading there is, if
// the request itself is still there. A graph can take longer to read than wait.
func (w *watcher) freshWithin(ctx, held context.Context) (*reading, error) {
	r, err := w.fresh(held)
	if err == nil {
		return r, nil
	}
	if last, _, _ := w.ask(ctx); last != nil && ctx.Err() == nil {
		return last, nil
	}
	return nil, err
}

// etagMatches reports whether an If-None-Match header names etag, with the
// weak comparison that HTTP uses for it: a proxy may have marked ours W/.
func etagMatches(header, etag string) bool {
	for tag := range strings.SplitSeq(header, ",") {
		tag = strings.TrimSpace(tag)
		if tag == "*" || strings.TrimPrefix(tag, "W/") == strings.TrimPrefix(etag, "W/") {
			return true
		}
	}
	return false
}

func tagged(v any) (body []byte, etag string, err error) {
	var buf bytes.Buffer
	if encodeErr := json.NewEncoder(&buf).Encode(v); encodeErr != nil {
		return nil, "", encodeErr
	}
	sum := sha256.Sum256(buf.Bytes())
	return buf.Bytes(), `"` + hex.EncodeToString(sum[:16]) + `"`, nil
}

// load answers GET /api/graph. With ?wait=seconds and If-None-Match, it holds
// the request until the graph differs from that, and then answers 304 if it does not.
func (s *server) load(w http.ResponseWriter, r *http.Request) {
	var wait time.Duration
	if q := r.URL.Query().Get("wait"); q != "" {
		n, err := strconv.Atoi(q)
		if err != nil || n < 0 {
			s.reply(w, nil, bad("wait is a number of seconds"))
			return
		}
		wait = time.Duration(min(n, int(maxWait/time.Second))) * time.Second
	}
	var got *reading
	var err error
	if etag := r.Header.Get("If-None-Match"); wait > 0 && etag != "" {
		got, err = s.watch.changed(r.Context(), etag, wait)
	} else {
		got, err = s.watch.fresh(r.Context())
	}
	if err == nil {
		err = got.err
	}
	if err != nil {
		s.reply(w, nil, err)
		return
	}
	h := w.Header()
	h.Set("Content-Type", "application/json")
	h.Set("Cache-Control", "no-cache")
	h.Add("Vary", "Accept-Encoding")
	body, etag, encoding := got.encoded(r)
	if encoding != "" {
		h.Set("Content-Encoding", encoding)
	}
	h.Set("ETag", etag)
	http.ServeContent(w, r, "", time.Time{}, bytes.NewReader(body))
}
