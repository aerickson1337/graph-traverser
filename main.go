// Command graph-traverser serves a web UI to browse and edit a Gremlin graph.
package main

import (
	"context"
	_ "embed" // the licenses below
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"os/signal"
	"runtime/debug"
	"strings"
	"syscall"

	"github.com/aerickson1337/graph-traverser/web"
)

var (
	//go:embed LICENSE
	license string
	//go:embed licenses/go.txt
	goLicenses string
)

// version is set by make build and make release.
var version = "dev"

// builtVersion is the version, or the one that Go knows: go install and go build in
// a clone set none, but Go notes the release or the commit.
func builtVersion() string {
	if info, ok := debug.ReadBuildInfo(); ok && version == "dev" && strings.HasPrefix(info.Main.Version, "v") {
		return info.Main.Version
	}
	return version
}

// licenses prints this program's license, then those of the code built into it, which
// they require to come with every copy.
func licenses(w io.Writer) error {
	ui, err := fs.ReadFile(web.Dist(), "licenses.txt")
	if err != nil {
		return err
	}
	_, err = io.WriteString(w, strings.Join([]string{"graph-traverser\n\n" + license, goLicenses, string(ui)}, "\n\n"))
	return err
}

func main() {
	if err := run(os.Args[1:]); err != nil {
		var exit *exec.ExitError
		if errors.As(err, &exit) && exit.ExitCode() >= 0 {
			os.Exit(exit.ExitCode())
		}
		if !errors.Is(err, flag.ErrHelp) {
			_, _ = fmt.Fprintln(os.Stderr, "graph-traverser:", err) // nothing to do if stderr is gone
			os.Exit(1)
		}
	}
}

func run(args []string) error {
	if name, rest := lookIn(args); name != "" {
		return inspectGraph(name, rest, os.Stdout)
	}
	switch strings.Join(args, " ") {
	case "help":
		args = []string{"-h"}
	case "version":
		args = []string{"-version"}
	}
	return view(args)
}

// view serves the viewer, or does one of the small things that its flags ask for.
func view(args []string) error {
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
	if len(opt.command) == 1 && opt.command[0] == "licenses" {
		return licenses(os.Stdout)
	}
	opt.server.Assets = web.Dist()
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	return serve(ctx, opt)
}
