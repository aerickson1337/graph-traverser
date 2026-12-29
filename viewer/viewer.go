// Package viewer is graph-traverser as an http.Handler, to serve from your own Go
// program: the browser UI and its API, for a Gremlin endpoint such as Amazon
// Neptune, JanusGraph or a TinkerPop Gremlin Server.
//
// Mount it under any path; the UI only uses relative URLs:
//
//	v, err := viewer.New(viewer.Options{URL: "wss://db.example.com:8182/gremlin"})
//	if err != nil { ... }
//	defer v.Close()
//	mux.Handle("/tools/graph/", http.StripPrefix("/tools/graph", requireLogin(v)))
//
// To stop, call [Viewer.Shutdown] before your server's Shutdown.
//
// The viewer has no login of its own, so put it behind yours. Reading is all or
// nothing: whoever reaches the viewer can read the whole graph, and there is no
// hiding some labels or properties from some users. What each user may change is
// up to [Options.Policy].
//
// Unlike the standalone program, the viewer accepts any host name. A login with
// cookies or headers is what keeps a DNS-rebinding page out, since that page has
// neither. Without a login, check r.Host yourself.
package viewer

import (
	"cmp"
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"log/slog"
	"maps"
	"net/http"
	"runtime/debug"
	"sync"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/graph"
	"github.com/aerickson1337/graph-traverser/internal/gremlin"
	"github.com/aerickson1337/graph-traverser/internal/server"
	"github.com/aerickson1337/graph-traverser/web"
)

// Options configures a Viewer. Only URL is required. The zero values are the
// careful choice: no console, and every change allowed unless ReadOnly or Policy
// says otherwise.
type Options struct {
	// URL is the Gremlin endpoint, such as wss://my-cluster.cluster-xyz.us-east-1.neptune.amazonaws.com:8182/gremlin.
	URL string
	// TraversalSource is the graph's traversal source; "g" if empty.
	TraversalSource string

	// Username and Password, if set, log in with SASL PLAIN.
	Username, Password string
	// Header, if set, gives the HTTP headers of each new connection's handshake.
	// It is called once per connection, so it can sign each one, as Neptune's
	// IAM authentication needs: see examples/neptune.
	Header func() http.Header
	// TLS, if set, is the TLS configuration of wss:// connections.
	TLS *tls.Config
	// Timeout bounds each request to the database; 30s if zero.
	Timeout time.Duration

	// ReadOnly refuses every change to the graph, for every user.
	ReadOnly bool
	// Console is what the Gremlin console may run; ConsoleOff if empty.
	Console Console
	// Policy, if set, decides per request whether the user may take an action,
	// within what ReadOnly and Console allow: it can only take away. Every
	// action other than [Edit] needs [Edit] as well. Use it with your own
	// login: for example, allow Edit only to the people in some group.
	Policy Policy

	// Limit is the most vertices loaded at once; 2000 if zero, as in the program.
	Limit int
	// Views are what users choose from, as the program's -views does: parts of the
	// graph, and the whole graph if it is one of them. A page opens with the first.
	// If empty, there is the whole graph and nothing to choose. They keep a large
	// graph quick to open, and hide nothing: users can still reach the rest of it.
	Views []View
	// Caption says what to write under vertices, as the program's -caption
	// does: property keys to try in order, and label=key for one label, such as
	// "name,code" or "airport=code,name". Each vertex shows its label if empty.
	// Users can still choose their own per label.
	Caption string
	// Logger gets what goes wrong, such as a database that cannot be reached;
	// slog.Default() if nil.
	Logger *slog.Logger
	// FrameAncestors are the pages that may show the viewer in a frame, such
	// as your admin dashboard: CSP sources, one each, such as "'self'" for
	// pages of the same origin or "https://admin.example.com". None if empty,
	// against clickjacking. A dashboard on another site also needs your login
	// cookie to be SameSite=None and Secure.
	FrameAncestors []string
	// Show and Hide change which parts of the viewer there are. Most programs need
	// neither: what cannot be used is not there, the address of the database is
	// hidden, and only users who may edit can export the whole graph.
	//
	// To hide a part keeps the page simple, and no secrets: except for PartExport
	// and PartAddress, its data can still be asked for.
	Show, Hide []Part
	// Theme gives the viewer the colors of your site; its own if empty.
	Theme Theme
	// Title is the name at the start of the bar, and of the browser's tab, such as that
	// of your site. If empty, it is "graph-traverser", and only there if the address of
	// the database is not.
	Title string
	// Logo is an image to show before Title: SVG, PNG, JPEG, WebP or GIF, of at most
	// 100 KB. It is also the icon of the browser's tab.
	Logo []byte
}

// Theme has the colors of the viewer; see [Options.Theme].
//
// If your site has one look, set only Light or only Dark: the viewer is then always
// that. If you set both or neither, each user has what their system asks for, and can
// switch.
type Theme struct {
	Light, Dark Colors
	// Labels are the colors of vertices, by label, such as "order": "#1f74d1". Other
	// labels keep one of the viewer's own.
	Labels map[string]string
}

// Colors are the four that the viewer makes its others from, each such as "#1f74d1".
// What is empty stays the viewer's own. [New] refuses text that is hard to read on
// Background or Panel.
type Colors struct {
	Background string // behind the graph
	Panel      string // of the bars, panes and dialogs
	Text       string
	Accent     string // of the main button of a place, and of what is chosen
}

func (t Theme) forServer() server.Theme {
	return server.Theme{Light: server.Colors(t.Light), Dark: server.Colors(t.Dark), Labels: maps.Clone(t.Labels)}
}

// Part is a part of the viewer; see [Options.Show] and [Options.Hide].
type Part string

const (
	PartTable   Part = server.PartTable   // the Table tab
	PartSchema  Part = server.PartSchema  // the Schema tab
	PartHistory Part = server.PartHistory // the panel of what changed
	PartExport  Part = server.PartExport  // the download of the whole graph, which is then refused too
	PartAddress Part = server.PartAddress // the address of the database, also in errors
)

func names(parts []Part) []string {
	out := make([]string, len(parts))
	for i, p := range parts {
		out[i] = string(p)
	}
	return out
}

// View is a named part of the graph; see [Options.Views].
type View struct {
	Name  string
	About string // in a sentence, for those who pick one
	// Whole makes it the whole graph, up to Limit. Then only Name and About are set.
	Whole bool
	// Start is what the view starts from: Gremlin traversals that give vertices or
	// edges, such as g.V().hasLabel('order').
	Start []string
	// Time is the property that says when, on what Start gives: a date, seconds or
	// milliseconds since 1970, or text such as 2026-12-22T10:00:00Z. Ranges are how
	// far back users can look, such as 12h, 7d or 1y; the first is on at first.
	// The two go together.
	Time   string
	Ranges []string
	// Edges are the ones to walk from each of those, as a traversal: what is at their
	// other end comes along. Such as both() for all, or out('placed').
	Edges string
}

// Console says what the console may run.
type Console string

const (
	ConsoleOff        Console = "off"        // no console
	ConsoleTraversals Console = "traversals" // Gremlin traversals, and no other code
	ConsoleScripts    Console = "groovy"     // any script the server runs: any code on the Gremlin Server
)

// A Policy decides what each user may do; see [Options.Policy].
type Policy interface {
	// Allow says whether the user of r may take action a. Reading is not an
	// action: whoever reaches the viewer can read.
	Allow(r *http.Request, a Action) bool
}

// PolicyFunc is a function as a [Policy].
type PolicyFunc func(r *http.Request, a Action) bool

// Allow calls f.
func (f PolicyFunc) Allow(r *http.Request, a Action) bool { return f(r, a) }

// Action is something a user may be allowed to do; see [Policy].
type Action string

const (
	Edit       Action = server.ActionEdit     // create, change and delete vertices, edges and properties
	Import     Action = server.ActionImport   // add the elements of a GraphSON file
	Generate   Action = server.ActionGenerate // add made-up test data
	UseConsole Action = server.ActionConsole  // run what the console allows
)

// Viewer serves the UI and its API. Create it with [New] and end it with
// [Viewer.Close].
type Viewer struct {
	h      *server.Viewer
	db     *gremlin.DB
	force  context.Context // canceled to end the requests still being answered
	cancel context.CancelFunc
	end    sync.Once // the watcher and the database

	mu     sync.Mutex
	busy   int           // requests being answered
	closed bool          // no new ones
	idle   chan struct{} // closed once closed and busy is 0
	gone   sync.Once     // closes idle
}

// New returns a viewer for the graph at o.URL. It does not connect yet: it
// connects on the first request, and again whenever the connection breaks, so
// it can start before the database is up.
func New(o Options) (*Viewer, error) {
	if err := o.check(); err != nil {
		return nil, err
	}
	caption, err := server.ParseCaption(o.Caption)
	if err != nil {
		return nil, fmt.Errorf("viewer: Options.Caption: %w", err)
	}
	views, err := graphViews(o.Views)
	if err != nil {
		return nil, fmt.Errorf("viewer: Options.Views: %w", err)
	}
	db := gremlin.New(gremlin.Config{
		URL: o.URL, TraversalSource: o.TraversalSource, Username: o.Username, Password: o.Password,
		Header: o.Header, TLS: o.TLS, Timeout: o.Timeout,
	})
	cfg := server.Config{
		Assets: web.Dist(), GremlinURL: o.URL, Source: o.TraversalSource,
		ReadOnly: o.ReadOnly, Console: string(o.Console), Limit: o.Limit, Views: views, Version: version(),
		Caption: caption, Logger: o.Logger, FrameAncestors: o.FrameAncestors,
		Show: names(o.Show), Hide: names(o.Hide), Embedded: true, Theme: o.Theme.forServer(),
		Brand: server.Brand{Title: o.Title, Logo: o.Logo},
		// Any host name: the login in front keeps a DNS-rebinding page out (see
		// the package doc). The program's check is for a viewer with no login.
		AllowedHosts: []string{"*"},
	}
	if o.Policy != nil {
		cfg.Allow = func(r *http.Request, action string) bool { return o.Policy.Allow(r, Action(action)) }
	}
	h, err := server.New(db, cfg)
	if err != nil {
		db.Close()
		return nil, err
	}
	v := &Viewer{h: h, db: db, idle: make(chan struct{})}
	v.force, v.cancel = context.WithCancel(context.Background())
	return v, nil
}

func graphViews(views []View) ([]graph.View, error) {
	out := make([]graph.View, len(views))
	for i, v := range views {
		out[i] = graph.View{Name: v.Name, About: v.About, Whole: v.Whole, Start: v.Start, Time: v.Time, Ranges: v.Ranges, Edges: v.Edges}
	}
	return out, graph.CheckViews(out)
}

// check refuses what cannot be right, and fills in the defaults.
func (o *Options) check() error {
	if o.URL == "" {
		return errors.New("viewer: Options.URL is empty")
	}
	switch o.Console {
	case "":
		o.Console = ConsoleOff
	case ConsoleOff, ConsoleTraversals, ConsoleScripts:
	default:
		return errors.New("viewer: Options.Console must be ConsoleOff, ConsoleTraversals or ConsoleScripts")
	}
	if o.Limit < 0 || o.Timeout < 0 {
		return errors.New("viewer: Options.Limit and Options.Timeout may not be negative")
	}
	if err := server.CheckFrameAncestors(o.FrameAncestors); err != nil {
		return fmt.Errorf("viewer: Options.FrameAncestors: %w", err)
	}
	if err := server.CheckParts(names(o.Show), names(o.Hide)); err != nil {
		return fmt.Errorf("viewer: Options.Show and Options.Hide: %w", err)
	}
	theme := o.Theme.forServer()
	if err := theme.Check(); err != nil {
		return fmt.Errorf("viewer: Options.Theme: %w", err)
	}
	brand := server.Brand{Title: o.Title, Logo: o.Logo}
	if err := brand.Check(); err != nil {
		return fmt.Errorf("viewer: Options.Logo: %w", err)
	}
	o.TraversalSource = cmp.Or(o.TraversalSource, "g")
	o.Timeout = cmp.Or(o.Timeout, 30*time.Second)
	o.Limit = cmp.Or(o.Limit, 2000)
	return nil
}

// ServeHTTP serves the UI at "/" and its API under "/api/". Mount it with
// http.StripPrefix to serve it under a path. Once shutting down, it answers 503.
func (v *Viewer) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	v.mu.Lock()
	if v.closed {
		v.mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(http.StatusServiceUnavailable)
		_, _ = w.Write([]byte(`{"error":"the graph viewer has shut down"}` + "\n"))
		return
	}
	v.busy++
	v.mu.Unlock()
	defer v.done()
	// A forced end cancels the request, and ends a read of its body that waits
	// for a slow client: canceling the context alone does not.
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	stop := context.AfterFunc(v.force, func() { //nolint:contextcheck // the viewer's end is meant to end the request
		cancel()
		_ = http.NewResponseController(w).SetReadDeadline(time.Now())
	})
	defer stop()
	v.h.ServeHTTP(w, r.WithContext(ctx))
}

func (v *Viewer) done() {
	v.mu.Lock()
	defer v.mu.Unlock()
	if v.busy--; v.busy == 0 && v.closed {
		v.gone.Do(func() { close(v.idle) })
	}
}

// Shutdown ends the viewer gracefully. It answers the requests that wait for a
// change in the graph at once, answers 503 to new ones, and waits for the rest.
// If ctx ends first, it cancels those that are left and returns ctx.Err() once
// they have ended. Either way it then closes the connection to the database,
// so nothing is left running when it returns.
//
// Call it before your server's Shutdown, with the same ctx: the requests that
// wait for a change would otherwise keep that waiting for up to 30 seconds.
//
//	_ = v.Shutdown(ctx)
//	_ = srv.Shutdown(ctx)
//
// Calling it again, or Close, waits for the first call to finish. Do not call it
// from a request to the viewer: it would wait for itself.
func (v *Viewer) Shutdown(ctx context.Context) error {
	v.mu.Lock()
	v.closed = true
	if v.busy == 0 {
		v.gone.Do(func() { close(v.idle) })
	}
	v.mu.Unlock()
	v.h.LetGo()
	var err error
	select {
	case <-v.idle: // all answered already: no error, even if ctx has ended
	default:
		select {
		case <-v.idle:
		case <-ctx.Done():
			err = ctx.Err()
			v.cancel()
			<-v.idle // canceled requests end soon: each query is canceled with them
		}
	}
	v.end.Do(func() {
		v.cancel()
		v.h.Wait() // the graph's reads in the background, which LetGo canceled
		v.db.Close()
	})
	return err
}

// Close ends the viewer now: as Shutdown, but it cancels the requests being
// answered instead of waiting for them. It returns nil; the error is for
// io.Closer.
func (v *Viewer) Close() error {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	_ = v.Shutdown(ctx)
	return nil
}

const module = "github.com/aerickson1337/graph-traverser"

// version is the version of graph-traverser built into this program, to show.
func version() string {
	info, ok := debug.ReadBuildInfo()
	if !ok {
		return "unknown"
	}
	if info.Main.Path == module {
		return info.Main.Version // "(devel)" in a build of this repository
	}
	for _, d := range info.Deps {
		if d.Path == module {
			if d.Replace != nil {
				return cmp.Or(d.Replace.Version, "(devel)") // a local replace has none
			}
			return d.Version
		}
	}
	return "unknown"
}
