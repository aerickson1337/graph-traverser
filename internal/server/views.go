package server

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"sync"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// maxOwn is how many views made in browsers may be looked at at once. Each costs a
// read every few seconds.
const maxOwn = 50

var errNoView = errors.New("there is no such view")

type readView = func(context.Context, time.Duration) (*graph.Reading, error)

// watchers has a watcher for the whole graph and one for each view, so that all
// who look at the same share its reads.
type watchers struct {
	*watcher // of the whole graph

	views  []*viewWatcher // the operator's
	reader func(view *graph.View, own bool) readView

	mu     sync.Mutex
	own    map[string]*viewWatcher // made in browsers, by the id that says what is in them
	closed bool                    // let go: no more of them
}

func newWatchers(views []graph.View, load func(context.Context) (any, error), reader func(*graph.View, bool) readView) *watchers {
	w := &watchers{watcher: newWatcher(load), reader: reader, own: map[string]*viewWatcher{}}
	for i := range views {
		if view := &views[i]; view.Whole {
			w.views = append(w.views, &viewWatcher{watcher: w.watcher, view: view, asked: map[string]time.Time{}})
		} else {
			w.views = append(w.views, newViewWatcher(view, reader(view, false)))
		}
	}
	return w
}

// add takes in a view that was made in a browser, and returns its id. The same view
// made twice is one, whatever it is called.
func (w *watchers) add(view graph.View) (string, error) {
	view.Name, view.About = "", ""
	text, err := json.Marshal(view)
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256(text)
	id := "own:" + hex.EncodeToString(sum[:16])
	w.mu.Lock()
	defer w.mu.Unlock()
	if w.closed {
		return "", errStopped
	}
	if one := w.own[id]; one != nil {
		one.used = time.Now()
		return id, nil
	}
	for other, one := range w.own {
		if time.Since(one.used) > one.idle && !one.reads() {
			delete(w.own, other)
		}
	}
	if len(w.own) >= maxOwn {
		return "", errors.New("too many views made in browsers are open at once. Try again later, or ask for this one to be offered to everyone")
	}
	one := newViewWatcher(&view, w.reader(&view, true))
	one.used = time.Now()
	w.own[id] = one
	return id, nil
}

// viewWatcher reads a view as far back as anyone who watches it looks, and no
// further. What the others want is cut from that.
type viewWatcher struct {
	*watcher
	view *graph.View

	used time.Time // when it was last named, for one made in a browser. watchers.mu guards it

	mu    sync.Mutex
	asked map[string]time.Time // when each range was last asked for
}

func newViewWatcher(view *graph.View, read readView) *viewWatcher {
	w := &viewWatcher{view: view, asked: map[string]time.Time{}}
	w.watcher = newWatcher(func(ctx context.Context) (any, error) {
		back := w.furthest()
		started := time.Now()
		got, err := read(ctx, back)
		if err != nil {
			return nil, err
		}
		return &viewReading{got, view, started, back}, nil
	})
	return w
}

// furthest is the longest range that someone asked for lately.
func (w *viewWatcher) furthest() (back time.Duration) {
	w.mu.Lock()
	defer w.mu.Unlock()
	for name, at := range w.asked {
		// A page asks again only after maxWait, if nothing changes.
		if time.Since(at) > w.idle {
			delete(w.asked, name)
		} else if _, d, err := w.view.Range(name); err == nil {
			back = max(back, d)
		}
	}
	return back
}

// viewReading is one read of a view, from which shorter ranges are cut.
type viewReading struct {
	*graph.Reading
	view *graph.View
	at   time.Time
	back time.Duration
}

func (r *viewReading) cut(name string) (any, bool) {
	_, d, err := r.view.Range(name)
	if err != nil || d > r.back {
		return nil, false
	}
	if d == r.back {
		return r.All, true
	}
	return r.Cut(r.at.Add(-d)), true
}

// reads says whether it reads the graph now and then.
func (w *viewWatcher) reads() bool {
	w.watcher.mu.Lock()
	defer w.watcher.mu.Unlock()
	return w.running
}

// get returns what a view gives, or with "*" the first one, and with "" the whole
// graph. If wait is set, it waits that long for one that the request does not have.
func (w *watchers) get(r *http.Request, view, back string, wait time.Duration) (*reading, error) {
	watch, part := w.watcher, ""
	if view != "" {
		one, err := w.named(view)
		if err != nil {
			return nil, err
		}
		if part, _, err = one.view.Range(back); err != nil {
			return nil, badRequest{err}
		}
		one.mu.Lock()
		one.asked[part] = time.Now()
		one.mu.Unlock()
		watch = one.watcher
	}
	var got *reading
	var err error
	if etag := r.Header.Get("If-None-Match"); wait > 0 && etag != "" {
		got, err = watch.changedPart(r.Context(), part, etag, wait)
	} else {
		got, err = watch.freshPart(r.Context(), part)
	}
	if err != nil {
		return nil, err
	}
	return got, got.err
}

// named finds a view by its name, or by the id that add gave it.
func (w *watchers) named(name string) (*viewWatcher, error) {
	for _, one := range w.views {
		if name == "*" || one.view.Name == name {
			return one, nil
		}
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	if one := w.own[name]; one != nil {
		one.used = time.Now()
		return one, nil
	}
	return nil, fmt.Errorf("%w as %q", errNoView, name)
}

// whole says whether a view is the whole graph, as "" is.
func (w *watchers) whole(name string) (bool, error) {
	if name == "" {
		return true, nil
	}
	one, err := w.named(name)
	return err == nil && one.view.Whole, err
}

func (w *watchers) all() []*watcher {
	out := []*watcher{w.watcher}
	for _, one := range w.views {
		if !one.view.Whole {
			out = append(out, one.watcher)
		}
	}
	w.mu.Lock()
	defer w.mu.Unlock()
	for _, one := range w.own {
		out = append(out, one.watcher)
	}
	return out
}

func (w *watchers) wrote() {
	for _, one := range w.all() {
		one.wrote()
	}
}

func (w *watchers) letGo() {
	w.mu.Lock()
	w.closed = true
	w.mu.Unlock()
	for _, one := range w.all() {
		one.letGo()
	}
}

func (w *watchers) wait() {
	for _, one := range w.all() {
		one.wait()
	}
}

// beyond answers a request for what a view gives and more vertices besides. Only
// those are read for it: the rest is what everyone with this view has.
func (s *server) beyond(r *http.Request, in *SubgraphRequest, ids []any) (*graph.Snapshot, error) {
	got, err := s.watch.get(r, in.View, in.Range, 0)
	if err != nil {
		return nil, err
	}
	base, ok := got.value.(*graph.Snapshot)
	if !ok {
		return nil, errors.New("the view gave no graph")
	}
	return s.db.Beyond(r.Context(), base, ids, in.Expand.value, neighborRows)
}

// ownView answers POST /api/view: a view that someone made in the browser.
func (s *server) ownView(_ context.Context, in *graph.View) (any, error) {
	if err := in.Check(); err != nil {
		return nil, badRequest{err}
	}
	if in.Whole {
		return nil, bad("the whole graph is not a view of one's own")
	}
	id, err := s.watch.add(*in)
	return OwnView{ID: id}, err
}
