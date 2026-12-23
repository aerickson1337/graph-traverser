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
	// After a slow read, the database rests this many times as long as that took, up to
	// restMost: on a huge graph the watching may not keep it busy.
	restTimes = 9
	restMost  = 30 * time.Second
)

// errStopped answers a request that needs a read of the graph after letGo.
var errStopped = errors.New("the viewer is shutting down")

// A read of the graph, as it is sent.
type reading struct {
	body          []byte
	etag          string
	value         any // what body says
	err           error
	started, done time.Time
	seq           uint64 // the write count when the read started

	zipOnce sync.Once
	zipped  []byte // body gzipped, made the first time a browser asks for it; nil if it would not be smaller

	partsMu sync.Mutex
	parts   map[string]*reading // what was cut from it, by range
}

// cutter is a value of which some browsers want only a part, such as the last day of a week.
type cutter interface {
	// cut returns the part, and false if the value does not reach that far.
	cut(part string) (any, bool)
}

// part is the reading that a browser gets who asked for this part of it, or nil if
// it does not have that. It is made once for all who ask.
func (r *reading) part(name string) *reading {
	if r == nil {
		return nil
	}
	c, ok := r.value.(cutter)
	if r.err != nil || !ok {
		return r
	}
	r.partsMu.Lock()
	defer r.partsMu.Unlock()
	if made, known := r.parts[name]; known {
		return made
	}
	v, ok := c.cut(name)
	if !ok {
		return nil
	}
	made := &reading{value: v, started: r.started, done: r.done, seq: r.seq}
	made.body, made.etag, made.err = tagged(v)
	if r.parts == nil {
		r.parts = map[string]*reading{}
	}
	r.parts[name] = made
	return made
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
		case <-time.After(w.pause(r)):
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

// pause is how long to wait after a reading before the next.
func (w *watcher) pause(r *reading) time.Duration {
	return max(w.every, min(restTimes*r.done.Sub(r.started), restMost))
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
	r.value, r.err = v, err
	if _, inParts := v.(cutter); err == nil && !inParts {
		r.body, r.etag, r.err = tagged(v)
	}
}

// fresh returns a reading that saw every write of ours, and that finished less
// than one interval ago or began after the call did.
func (w *watcher) fresh(ctx context.Context) (*reading, error) { return w.freshPart(ctx, "") }

// freshPart is fresh for a part of what is read, which that read may not have reached.
func (w *watcher) freshPart(ctx context.Context, part string) (*reading, error) {
	return w.recentPart(ctx, part, func(*reading) time.Duration { return w.every })
}

// recentPart is freshPart for a reading that may be as old as age says.
func (w *watcher) recentPart(ctx context.Context, part string, age func(*reading) time.Duration) (*reading, error) {
	called := time.Now()
	for {
		last, read, writes := w.ask(ctx)
		if got := last.part(part); got != nil && got.seq >= writes && (time.Since(got.done) < age(got) || !got.started.Before(called)) {
			return got, nil
		}
		w.soon()
		select {
		case <-read:
		case <-ctx.Done():
			return nil, ctx.Err()
		case <-w.stop: // no read may come: run has ended, or will not start
			if got := last.part(part); got != nil {
				return got, nil
			}
			return nil, errStopped
		}
	}
}

// changed returns the first recent reading that If-None-Match does not match,
// or the latest one once wait has passed or the server shuts down.
func (w *watcher) changed(ctx context.Context, ifNoneMatch string, wait time.Duration) (*reading, error) {
	return w.changedPart(ctx, "", ifNoneMatch, wait)
}

// changedPart is changed for a part of what is read.
func (w *watcher) changedPart(ctx context.Context, part, ifNoneMatch string, wait time.Duration) (*reading, error) {
	held, cancel := context.WithTimeout(ctx, wait)
	defer cancel()
	got, err := w.recentWithin(ctx, held, part)
	if got == nil || err != nil {
		return got, err
	}
	for {
		last, read, writes := w.ask(ctx)
		if newer := last.part(part); newer != nil {
			got = newer
		}
		if got.seq >= writes && got.differs(ifNoneMatch) {
			return got, nil
		}
		select {
		case <-read:
		case <-held.Done():
			return got, ctx.Err() // nil if only wait has passed
		case <-w.stop:
			return got, nil
		}
	}
}

// differs says whether the reading is news to a browser with this If-None-Match. A failure always is.
func (r *reading) differs(ifNoneMatch string) bool {
	return r.err != nil || !etagMatches(ifNoneMatch, r.etag)
}

// recentWithin returns a reading for a browser that watches, which does not hurry the
// next one, until held ends: then the latest reading there is, if the request itself
// is still there. A graph can take longer to read than wait.
func (w *watcher) recentWithin(ctx, held context.Context, part string) (*reading, error) {
	r, err := w.recentPart(held, part, w.pause)
	if err == nil {
		return r, nil
	}
	last, _, _ := w.ask(ctx)
	if got := last.part(part); got != nil && ctx.Err() == nil {
		return got, nil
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
// ?view= names one of the operator's views, and ?range= is how far back to look in it.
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
	got, err := s.watch.get(r, r.URL.Query().Get("view"), r.URL.Query().Get("range"), wait)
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
