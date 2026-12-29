package main

import (
	"cmp"
	"errors"
	"flag"
	"fmt"
	"io"
	"maps"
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

To look into a graph from a terminal, for people and for coding agents:

  graph-traverser schema                   labels, properties with their types, connections
  graph-traverser find words or key:value  elements that match, as in the search box
  graph-traverser show id                  one vertex, and what it is connected to
  graph-traverser query "g.V()..."         what a traversal gives. It may only read
  graph-traverser check                    what is often a mistake in the data, and where
  graph-traverser changes -- command ...   run a command, and say what it did to the graph

Say where the graph is with -url and -source, or with GRAPH_TRAVERSER_URL and
GRAPH_TRAVERSER_SOURCE. The defaults are ws://localhost:8182/gremlin and g. Each of these
commands has more flags, and explains itself with -h.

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
	connectionFlags(fl, &opt.db)
	fl.StringVar(&opt.listen, "listen", "127.0.0.1:8183", "`address` to serve the viewer on")
	fl.BoolVar(&opt.server.ReadOnly, "read-only", false, "refuse every change, including the console")
	fl.StringVar(&opt.server.Console, "console", server.ConsoleGroovy, "what the console runs: groovy for any script, traversals for Gremlin and no code, or off")
	fl.IntVar(&opt.server.Limit, "limit", 2000, "most `vertices` to load at once")
	caption := fl.String("caption", "", "what to write under vertices: property `keys` to try in order, or label=key for one label, as in name,code or airport=code (default: the label)")
	views := fl.String("views", "", "JSON `file` with the views to choose from: named parts of the graph, or all of it. A page opens with the first (default: the whole graph)")
	hosts := fl.String("allow-host", "", "comma-separated domain `names` the viewer may be reached under; IPs and localhost always work")
	frames := fl.String("frame-ancestors", "", "space-separated `pages` that may show the viewer in a frame, as 'self' or https://admin.example.com (default: none)")
	hide := fl.String("hide", "", "comma-separated `parts` of the viewer to leave out: table, schema, history, export, address (default: none)")
	theme := fl.String("theme", "", "JSON `file` with the colors of the viewer and of labels (default: its own)")
	fl.StringVar(&opt.server.Brand.Title, "title", "", "`name` at the start of the bar and of the browser's tab, such as that of your site (default: the address)")
	logo := fl.String("logo", "", "image `file` to show before -title: SVG, PNG, JPEG, WebP or GIF")
	showVersion := fl.Bool("version", false, "print the version")

	if err := fromEnvironment(fl); err != nil {
		return nil, err
	}
	if err := parse(fl, args, "graph-traverser -h"); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			_, _ = fmt.Fprint(os.Stdout, usage)
			fl.SetOutput(os.Stdout)
			fl.PrintDefaults()
		}
		return nil, err
	}
	if *showVersion {
		fmt.Println(builtVersion())
		return nil, errDone
	}
	opt.command = fl.Args()
	embedded := slices.Contains(args, "--")
	if err := opt.checkCommand(embedded); err != nil {
		return nil, err
	}
	if err := opt.check(); err != nil {
		return nil, err
	}
	if err := cmp.Or(opt.read(*views, *caption, *frames, *hide), opt.dress(*theme, *logo)); err != nil {
		return nil, err
	}
	var err error
	opt.db.URL, err = gremlinURL(opt.db.URL, embedded)
	opt.db.Password = os.Getenv("GRAPH_TRAVERSER_PASSWORD")
	opt.server.GremlinURL, opt.server.AllowedHosts, opt.server.Version = opt.db.URL, splitList(*hosts), builtVersion()
	opt.server.Source = opt.db.TraversalSource
	return opt, err
}

// parse is fl.Parse without all of the help after a mistake, which buries what is wrong.
func parse(fl *flag.FlagSet, args []string, help string) error {
	fl.SetOutput(io.Discard)
	fl.Usage = func() {}
	err := fl.Parse(args)
	if err == nil || errors.Is(err, flag.ErrHelp) {
		return err
	}
	return fmt.Errorf("%w. %q lists the flags", err, help)
}

// connectionFlags are those that say how to reach the database.
func connectionFlags(fl *flag.FlagSet, db *gremlin.Config) {
	fl.StringVar(&db.URL, "url", "", "Gremlin `URL` (default ws://localhost:8182/gremlin, or this host's own name with -- command)")
	fl.StringVar(&db.TraversalSource, "source", "g", "`name` of the traversal source")
	fl.StringVar(&db.Username, "username", "", "Gremlin `user`, if the server asks for one")
	fl.BoolVar(&db.SkipTLSVerify, "skip-tls-verify", false, "accept any certificate on wss:// URLs")
	fl.DurationVar(&db.Timeout, "query-timeout", 30*time.Second, "longest a query may run")
}

// read takes in the flags that say more than one thing.
func (opt *options) read(views, caption, frames, hide string) (err error) {
	if opt.server.Views, err = readViews(views); err != nil {
		return fmt.Errorf("-views: %w", err)
	}
	if opt.server.Caption, err = server.ParseCaption(caption); err != nil {
		return fmt.Errorf("-caption: %w", err)
	}
	if opt.server.FrameAncestors = strings.Fields(frames); server.CheckFrameAncestors(opt.server.FrameAncestors) != nil {
		return fmt.Errorf("-frame-ancestors: %w", server.CheckFrameAncestors(opt.server.FrameAncestors))
	}
	opt.server.Hide = splitList(hide)
	if err := server.CheckParts(nil, opt.server.Hide); err != nil {
		return fmt.Errorf("-hide: %w", err)
	}
	return nil
}

// dress takes in the files that give the viewer the look of a site.
func (opt *options) dress(theme, logo string) error {
	if theme != "" {
		b, err := os.ReadFile(theme)
		if err == nil {
			opt.server.Theme, err = server.ParseTheme(b)
		}
		if err != nil {
			return fmt.Errorf("-theme: %w", err)
		}
	}
	if logo != "" {
		b, err := os.ReadFile(logo)
		if err == nil {
			opt.server.Brand.Logo = b
			err = opt.server.Brand.Check()
		}
		if err != nil {
			return fmt.Errorf("-logo: %w", err)
		}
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

// checkCommand refuses a word that is neither a command to run nor one of the program's own.
func (opt *options) checkCommand(embedded bool) error {
	if len(opt.command) == 0 || embedded || slices.Contains([]string{"healthcheck", "licenses"}, opt.command[0]) {
		return nil
	}
	if isLookCommand(opt.command[0]) {
		return fmt.Errorf("%s does not take the flags of the viewer. \"graph-traverser %s -h\" lists its own", opt.command[0], opt.command[0])
	}
	return fmt.Errorf("there is no command %q. The commands are %s. To start a server with the viewer, put -- before its command",
		opt.command[0], strings.Join(slices.Sorted(maps.Keys(lookCommands())), ", "))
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
