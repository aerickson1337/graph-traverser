package main

import (
	"errors"
	"flag"
	"fmt"
	"net/url"
	"os"
	"slices"
	"strings"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/graph"
	"github.com/aerickson1337/graph-traverser/internal/gremlin"
	"github.com/aerickson1337/graph-traverser/internal/server"
)

const usage = `graph-traverser: browse and edit a Gremlin graph in the browser.

  graph-traverser [flags]                  connect to a Gremlin server
  graph-traverser [flags] -- command ...   also start the server, and stop with it
  graph-traverser healthcheck              exit 0 if a local viewer answers
  graph-traverser licenses                 the licenses of the code built into it

Every flag can also be set by an environment variable: -read-only is
GRAPH_TRAVERSER_READ_ONLY. The password has no flag, because other users can see
flags: set GRAPH_TRAVERSER_PASSWORD.

`

type options struct {
	listen  string
	command []string // what comes after --
	db      gremlin.Config
	server  server.Config
}

var errDone = errors.New("nothing left to do")

func parseOptions(args []string) (*options, error) {
	opt := &options{}
	fl := flag.NewFlagSet("graph-traverser", flag.ContinueOnError)
	fl.Usage = func() {
		_, _ = fmt.Fprint(fl.Output(), usage)
		fl.PrintDefaults()
	}
	fl.StringVar(&opt.db.URL, "url", "", "Gremlin `URL` (default ws://localhost:8182/gremlin, or this host's own name with -- command)")
	fl.StringVar(&opt.listen, "listen", "127.0.0.1:8183", "`address` to serve the viewer on")
	fl.StringVar(&opt.db.TraversalSource, "source", "g", "`name` of the traversal source")
	fl.StringVar(&opt.db.Username, "username", "", "Gremlin `user`, if the server asks for one")
	fl.BoolVar(&opt.db.SkipTLSVerify, "skip-tls-verify", false, "accept any certificate on wss:// URLs")
	fl.DurationVar(&opt.db.Timeout, "query-timeout", 30*time.Second, "longest a query may run")
	fl.BoolVar(&opt.server.ReadOnly, "read-only", false, "refuse every change, including the console")
	fl.StringVar(&opt.server.Console, "console", server.ConsoleGroovy, "what the console runs: groovy for any script, traversals for Gremlin and no code, or off")
	fl.IntVar(&opt.server.Limit, "limit", 2000, "most `vertices` to load at once")
	caption := fl.String("caption", "", "what to write under vertices: property `keys` to try in order, or label=key for one label, as in name,code or airport=code (default: the label)")
	views := fl.String("views", "", "JSON `file` with the views to choose from: named parts of the graph, or all of it. A page opens with the first (default: the whole graph)")
	hosts := fl.String("allow-host", "", "comma-separated domain `names` the viewer may be reached under; IPs and localhost always work")
	frames := fl.String("frame-ancestors", "", "space-separated `pages` that may show the viewer in a frame, as 'self' or https://admin.example.com (default: none)")
	showVersion := fl.Bool("version", false, "print the version")

	if err := fromEnvironment(fl); err != nil {
		return nil, err
	}
	if err := fl.Parse(args); err != nil {
		return nil, err
	}
	if *showVersion {
		fmt.Println(builtVersion())
		return nil, errDone
	}
	opt.command = fl.Args()
	embedded := slices.Contains(args, "--")
	if len(opt.command) > 0 && !embedded && !slices.Contains([]string{"healthcheck", "licenses"}, opt.command[0]) {
		return nil, fmt.Errorf("unexpected argument %q (put -- before a command to run)", opt.command[0])
	}
	if err := opt.check(); err != nil {
		return nil, err
	}
	if err := opt.read(*views, *caption, *frames); err != nil {
		return nil, err
	}
	var err error
	opt.db.URL, err = gremlinURL(opt.db.URL, embedded)
	opt.db.Password = os.Getenv("GRAPH_TRAVERSER_PASSWORD")
	opt.server.GremlinURL, opt.server.AllowedHosts, opt.server.Version = opt.db.URL, splitList(*hosts), builtVersion()
	opt.server.Source = opt.db.TraversalSource
	return opt, err
}

// read takes in the flags that say more than one thing.
func (opt *options) read(views, caption, frames string) (err error) {
	if opt.server.Views, err = readViews(views); err != nil {
		return fmt.Errorf("-views: %w", err)
	}
	if opt.server.Caption, err = server.ParseCaption(caption); err != nil {
		return fmt.Errorf("-caption: %w", err)
	}
	if opt.server.FrameAncestors = strings.Fields(frames); server.CheckFrameAncestors(opt.server.FrameAncestors) != nil {
		return fmt.Errorf("-frame-ancestors: %w", server.CheckFrameAncestors(opt.server.FrameAncestors))
	}
	return nil
}

func readViews(file string) ([]graph.View, error) {
	if file == "" {
		return nil, nil
	}
	b, err := os.ReadFile(file)
	if err != nil {
		return nil, err
	}
	return graph.ParseViews(b)
}

// check refuses values that make no sense, and turns the console off when nothing may change.
func (opt *options) check() error {
	if opt.server.Limit < 1 {
		return errors.New("-limit must be at least 1")
	}
	if !slices.Contains([]string{server.ConsoleGroovy, server.ConsoleTraversals, server.ConsoleOff}, opt.server.Console) {
		return errors.New("-console must be groovy, traversals or off")
	}
	if opt.server.ReadOnly {
		opt.server.Console = server.ConsoleOff // a script or a traversal can change anything
	}
	return nil
}

// fromEnvironment sets flags from variables. The command line is read later, and wins.
func fromEnvironment(fl *flag.FlagSet) error {
	var first error
	fl.VisitAll(func(f *flag.Flag) {
		name := "GRAPH_TRAVERSER_" + strings.ToUpper(strings.ReplaceAll(f.Name, "-", "_"))
		v := os.Getenv(name)
		if v == "" || f.Name == "version" {
			return
		}
		if err := fl.Set(f.Name, v); err != nil && first == nil {
			first = fmt.Errorf("%s: %w", name, err)
		}
	})
	return first
}

func gremlinURL(s string, embedded bool) (string, error) {
	if s == "" {
		return "ws://" + defaultHost(embedded) + ":8182/gremlin", nil
	}
	bare := !strings.Contains(s, "://")
	if bare {
		s = "ws://" + s
	}
	u, err := url.Parse(s)
	if err != nil || u.Host == "" {
		return "", errors.New("-url is not a valid URL")
	}
	if bare && u.Port() == "" {
		u.Host = strings.TrimSuffix(u.Host, ":") + ":8182" // a URL with a scheme means that scheme's port
	}
	scheme, ok := map[string]string{"ws": "ws", "wss": "wss", "http": "ws", "https": "wss"}[u.Scheme]
	if !ok {
		return "", fmt.Errorf("-url must start with ws:// or wss://, not %s://", u.Scheme)
	}
	u.Scheme = scheme
	if u.Path == "" || u.Path == "/" {
		u.Path = "/gremlin"
	}
	return u.String(), nil
}

// defaultHost is localhost, except next to a Gremlin Server in its official
// image. That one binds to the container's own address, which is what the host
// name stands for.
func defaultHost(embedded bool) string {
	if name, err := os.Hostname(); embedded && err == nil {
		return name
	}
	return "localhost"
}

func splitList(s string) (out []string) {
	for p := range strings.SplitSeq(s, ",") {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}
