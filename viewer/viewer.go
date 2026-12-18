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
// The viewer has no login of its own. Whoever reaches it can read the whole
// graph, so put it behind yours. What each user may change is up to
// [Options.Allow].
package viewer

import (
	"crypto/tls"
	"errors"
	"net/http"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/gremlin"
	"github.com/aerickson1337/graph-traverser/internal/server"
	"github.com/aerickson1337/graph-traverser/web"
)

// Options configures a Viewer. Only URL is required. The zero values are the
// careful choice: no console, and every change allowed unless ReadOnly or Allow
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
	// Allow, if set, decides per request whether the user may take an action,
	// within what ReadOnly and Console allow: it can only take away. Every
	// action other than [Edit] needs [Edit] as well. Use it with your own
	// login: for example, allow Edit only to the people in some group.
	Allow func(r *http.Request, a Action) bool

	// Limit is the most vertices loaded at once; 2000 if zero, as in the program.
	Limit int
	// Version is shown in the UI and in /api/info.
	Version string
}

// Console says what the console may run.
type Console string

const (
	ConsoleOff        Console = "off"        // no console
	ConsoleTraversals Console = "traversals" // Gremlin traversals, and no other code
	ConsoleScripts    Console = "groovy"     // any script the server runs: any code on the Gremlin Server
)

// Action is something a user may be allowed to do; see [Options.Allow]. Reading
// is not one: whoever reaches the viewer can read.
type Action string

const (
	Edit       Action = server.ActionEdit     // create, change and delete vertices, edges and properties
	Import     Action = server.ActionImport   // add the elements of a GraphSON file
	Generate   Action = server.ActionGenerate // add made-up test data
	UseConsole Action = server.ActionConsole  // run what the console allows
)

// Viewer serves the UI and its API. Create it with [New] and end it with Close.
type Viewer struct {
	h  *server.Viewer
	db *gremlin.DB
}

// New returns a viewer for the graph at o.URL. It does not connect yet: it
// connects on the first request, and again whenever the connection breaks, so
// it can start before the database is up.
func New(o Options) (*Viewer, error) {
	if o.URL == "" {
		return nil, errors.New("viewer: Options.URL is empty")
	}
	switch o.Console {
	case "":
		o.Console = ConsoleOff
	case ConsoleOff, ConsoleTraversals, ConsoleScripts:
	default:
		return nil, errors.New("viewer: Options.Console must be ConsoleOff, ConsoleTraversals or ConsoleScripts")
	}
	if o.TraversalSource == "" {
		o.TraversalSource = "g"
	}
	if o.Timeout == 0 {
		o.Timeout = 30 * time.Second
	}
	if o.Limit == 0 {
		o.Limit = 2000
	}
	db := gremlin.New(gremlin.Config{
		URL: o.URL, TraversalSource: o.TraversalSource, Username: o.Username, Password: o.Password,
		Header: o.Header, TLS: o.TLS, Timeout: o.Timeout,
	})
	cfg := server.Config{
		Assets: web.Dist(), GremlinURL: o.URL, Source: o.TraversalSource,
		ReadOnly: o.ReadOnly, Console: string(o.Console), Limit: o.Limit, Version: o.Version,
		// Whatever serves this checks the host names itself; the check in the
		// program is for a viewer that anyone on the machine can reach.
		AllowedHosts: []string{"*"},
	}
	if o.Allow != nil {
		cfg.Allow = func(r *http.Request, action string) bool { return o.Allow(r, Action(action)) }
	}
	h, err := server.New(db, cfg)
	if err != nil {
		db.Close()
		return nil, err
	}
	return &Viewer{h: h, db: db}, nil
}

// ServeHTTP serves the UI at "/" and its API under "/api/". Mount it with
// http.StripPrefix to serve it under a path.
func (v *Viewer) ServeHTTP(w http.ResponseWriter, r *http.Request) { v.h.ServeHTTP(w, r) }

// Close answers the requests that wait for changes, stops reading the graph and
// closes the connection. Call it after http.Server.Shutdown, or register
// [Viewer.LetGo] with RegisterOnShutdown so that Shutdown does not wait for them.
func (v *Viewer) Close() {
	v.h.LetGo()
	v.db.Close()
}

// LetGo answers the requests that wait for a change in the graph at once, and
// holds no more: for http.Server.RegisterOnShutdown, since Shutdown does not
// end requests by itself and those can wait for 30 seconds.
func (v *Viewer) LetGo() { v.h.LetGo() }
