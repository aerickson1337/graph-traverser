// Package viewer is graph-traverser as an http.Handler, to serve from your own Go
// program: the browser UI and its API, for a Gremlin endpoint such as Amazon
// Neptune, JanusGraph or a TinkerPop Gremlin Server.
//
// Mount it under any path; the UI only uses relative URLs:
//
//	v, err := viewer.New(viewer.Options{URL: "wss://db.example.com:8182/gremlin"})
//	if err != nil { ... }
//	srv.RegisterOnShutdown(v.Close) // see [Viewer.Close]
//	defer v.Close()
//	mux.Handle("/tools/graph/", http.StripPrefix("/tools/graph", requireLogin(v)))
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
	"crypto/tls"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"runtime/debug"
	"sync"
	"time"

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
	// Caption says what to write under vertices, as the program's -caption
	// does: property keys to try in order, and label=key for one label, such as
	// "name,code" or "airport=code,name". Each vertex shows its label if empty.
	// Users can still choose their own per label.
	Caption string
	// Logger gets what goes wrong, such as a database that cannot be reached;
	// slog.Default() if nil.
	Logger *slog.Logger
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
	h    *server.Viewer
	db   *gremlin.DB
	once sync.Once

	mu     sync.Mutex
	idle   *sync.Cond // signaled when busy drops to 0
	busy   int        // requests being answered
	closed bool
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
	db := gremlin.New(gremlin.Config{
		URL: o.URL, TraversalSource: o.TraversalSource, Username: o.Username, Password: o.Password,
		Header: o.Header, TLS: o.TLS, Timeout: o.Timeout,
	})
	cfg := server.Config{
		Assets: web.Dist(), GremlinURL: o.URL, Source: o.TraversalSource,
		ReadOnly: o.ReadOnly, Console: string(o.Console), Limit: o.Limit, Version: version(),
		Caption: caption, Logger: o.Logger,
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
	v := &Viewer{h: h, db: db}
	v.idle = sync.NewCond(&v.mu)
	return v, nil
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
	o.TraversalSource = cmp.Or(o.TraversalSource, "g")
	o.Timeout = cmp.Or(o.Timeout, 30*time.Second)
	o.Limit = cmp.Or(o.Limit, 2000)
	return nil
}

// ServeHTTP serves the UI at "/" and its API under "/api/". Mount it with
// http.StripPrefix to serve it under a path. After Close it answers 503.
func (v *Viewer) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	v.mu.Lock()
	if v.closed {
		v.mu.Unlock()
		http.Error(w, "the graph viewer has shut down", http.StatusServiceUnavailable)
		return
	}
	v.busy++
	v.mu.Unlock()
	defer func() {
		v.mu.Lock()
		if v.busy--; v.busy == 0 {
			v.idle.Broadcast()
		}
		v.mu.Unlock()
	}()
	v.h.ServeHTTP(w, r)
}

// Close shuts the viewer down. It answers the requests that wait for a change
// in the graph at once, refuses new ones, waits for the rest to be answered,
// and then closes the connection to the database. Calling it again does nothing.
//
// Have your server's Shutdown call it, with srv.RegisterOnShutdown(v.Close):
// Shutdown waits for open requests, and without Close the ones that wait for a
// change would keep it waiting for up to 30 seconds. Shutdown does not wait for
// Close itself, so also defer v.Close(): a second call returns once the first
// has finished.
//
// Do not call it from a request to the viewer: it would wait for itself.
func (v *Viewer) Close() {
	v.once.Do(func() {
		v.mu.Lock()
		v.closed = true
		v.mu.Unlock()
		v.h.LetGo()
		v.mu.Lock()
		for v.busy > 0 {
			v.idle.Wait()
		}
		v.mu.Unlock()
		v.h.Wait() // the graph's reads in the background, which LetGo canceled
		v.db.Close()
	})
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
