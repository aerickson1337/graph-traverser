// Command graph-traverser serves a web UI to browse and edit a Gremlin graph.
package main

import (
	"context"
	"embed"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"os/signal"
	"slices"
	"strings"
	"syscall"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/graph"
	"github.com/aerickson1337/graph-traverser/internal/server"
)

//go:embed web
var web embed.FS

var version = "dev"

const usage = `graph-traverser: browse and edit a Gremlin graph in the browser.

  graph-traverser [flags]                  connect to a Gremlin server
  graph-traverser [flags] -- command ...   also start the server, and stop with it
  graph-traverser healthcheck              exit 0 if a local viewer answers

Every flag can also be set by an environment variable: -read-only is
GRAPH_TRAVERSER_READ_ONLY. The password has no flag, because other users can see
flags: set GRAPH_TRAVERSER_PASSWORD.

`

func main() {
	if err := run(os.Args[1:]); err != nil {
		var exit *exec.ExitError
		if errors.As(err, &exit) && exit.ExitCode() >= 0 {
			os.Exit(exit.ExitCode())
		}
		if !errors.Is(err, flag.ErrHelp) {
			fmt.Fprintln(os.Stderr, "graph-traverser:", err)
			os.Exit(1)
		}
	}
}

type options struct {
	listen  string
	command []string // what comes after --
	db      graph.Config
	server  server.Config
}

var errDone = errors.New("nothing left to do")

func run(args []string) error {
	opt, err := parseOptions(args)
	if errors.Is(err, errDone) {
		return nil
	}
	if err != nil {
		return err
	}
	if len(opt.command) == 1 && opt.command[0] == "healthcheck" {
		return healthcheck(opt.listen)
	}
	if opt.server.Assets, err = fs.Sub(web, "web"); err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	return serve(ctx, opt)
}

func parseOptions(args []string) (*options, error) {
	opt := &options{}
	fl := flag.NewFlagSet("graph-traverser", flag.ContinueOnError)
	fl.Usage = func() {
		fmt.Fprint(fl.Output(), usage)
		fl.PrintDefaults()
	}
	fl.StringVar(&opt.db.URL, "url", "", "Gremlin `URL` (default ws://localhost:8182/gremlin, or this host's own name with -- command)")
	fl.StringVar(&opt.listen, "listen", "127.0.0.1:8183", "`address` to serve the viewer on")
	fl.StringVar(&opt.db.TraversalSource, "source", "g", "`name` of the traversal source")
	fl.StringVar(&opt.db.Username, "username", "", "Gremlin `user`, if the server asks for one")
	fl.BoolVar(&opt.db.SkipTLSVerify, "skip-tls-verify", false, "accept any certificate on wss:// URLs")
	fl.DurationVar(&opt.db.Timeout, "query-timeout", 30*time.Second, "longest a query may run")
	fl.BoolVar(&opt.server.ReadOnly, "read-only", false, "refuse every change, including the console")
	fl.IntVar(&opt.server.Limit, "limit", 2000, "most `vertices` to load at once")
	hosts := fl.String("allow-host", "", "comma-separated domain `names` the viewer may be reached under; IPs and localhost always work")
	showVersion := fl.Bool("version", false, "print the version")

	if err := fromEnvironment(fl); err != nil {
		return nil, err
	}
	if err := fl.Parse(args); err != nil {
		return nil, err
	}
	if *showVersion {
		fmt.Println(version)
		return nil, errDone
	}
	opt.command = fl.Args()
	embedded := slices.Contains(args, "--")
	if len(opt.command) > 0 && !embedded && opt.command[0] != "healthcheck" {
		return nil, fmt.Errorf("unexpected argument %q (put -- before a command to run)", opt.command[0])
	}
	if opt.server.Limit < 1 {
		return nil, errors.New("-limit must be at least 1")
	}
	var err error
	opt.db.URL, err = gremlinURL(opt.db.URL, embedded)
	opt.db.Password = os.Getenv("GRAPH_TRAVERSER_PASSWORD")
	opt.server.GremlinURL, opt.server.AllowedHosts, opt.server.Version = opt.db.URL, splitList(*hosts), version
	return opt, err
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

// serve runs until ctx ends, the server fails, or the command exits.
func serve(ctx context.Context, opt *options) error {
	db := graph.New(opt.db)
	defer db.Close()
	ln, err := new(net.ListenConfig).Listen(ctx, "tcp", opt.listen)
	if err != nil {
		return err
	}
	srv := &http.Server{ReadHeaderTimeout: 10 * time.Second, Handler: server.New(db, opt.server)}
	done := make(chan error, 2)
	if len(opt.command) > 0 {
		if startErr := start(ctx, opt.command, done); startErr != nil {
			return startErr
		}
	}
	go func() { done <- srv.Serve(ln) }()
	slog.Info("graph-traverser is ready", "open", browserURL(ln.Addr()), "gremlin", redact(opt.db.URL), "read_only", opt.server.ReadOnly)

	select {
	case err = <-done:
	case <-ctx.Done():
		if len(opt.command) > 0 {
			<-done // let the database shut down before we go
		}
	}
	if ctx.Err() != nil {
		err = nil // asked to stop
	}
	shut, cancel := context.WithTimeout(context.WithoutCancel(ctx), 3*time.Second)
	defer cancel()
	if shutErr := srv.Shutdown(shut); shutErr != nil {
		slog.Warn("some requests were cut off", "err", shutErr)
	}
	return err
}

func browserURL(addr net.Addr) string {
	if a, ok := addr.(*net.TCPAddr); ok && a.IP.IsUnspecified() {
		return fmt.Sprintf("http://localhost:%d", a.Port)
	}
	return "http://" + addr.String()
}

// start runs the command next to the viewer, and reports its end to done.
func start(ctx context.Context, command []string, done chan<- error) error {
	child := exec.CommandContext(ctx, command[0], command[1:]...) //nolint:gosec // running what the user typed is the feature
	child.Stdin, child.Stdout, child.Stderr = os.Stdin, os.Stdout, os.Stderr
	child.Cancel = func() error { return child.Process.Signal(syscall.SIGTERM) }
	child.WaitDelay = 20 * time.Second
	if err := child.Start(); err != nil {
		return err
	}
	go func() { done <- child.Wait() }()
	return nil
}

func gremlinURL(s string, embedded bool) (string, error) {
	if s == "" {
		return "ws://" + defaultHost(embedded) + ":8182/gremlin", nil
	}
	if !strings.Contains(s, "://") {
		s = "ws://" + s
	}
	u, err := url.Parse(s)
	if err != nil || u.Host == "" {
		return "", errors.New("-url is not a valid URL")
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

func redact(s string) string {
	u, err := url.Parse(s)
	if err != nil {
		return "?"
	}
	u.User, u.RawQuery = nil, ""
	return u.String()
}

func splitList(s string) (out []string) {
	for p := range strings.SplitSeq(s, ",") {
		if p = strings.TrimSpace(p); p != "" {
			out = append(out, p)
		}
	}
	return out
}

func healthcheck(listen string) error {
	_, port, err := net.SplitHostPort(listen)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://127.0.0.1:"+port+"/healthz", http.NoBody)
	if err != nil {
		return err
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		return err
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("the viewer answered %s", res.Status)
	}
	return nil
}
