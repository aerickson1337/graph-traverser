// Command graph-traverser serves a web UI to browse and edit a Gremlin graph.
package main

import (
	"context"
	"embed"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"os/signal"
	"strings"
	"syscall"
)

// The browser UI, as `make web` builds it.
//
//go:embed all:web/dist
var web embed.FS

var (
	//go:embed LICENSE
	license string
	//go:embed licenses/go.txt
	goLicenses string
)

var version = "dev"

// licenses prints this program's license, then those of the code built into it, which
// they require to come with every copy.
func licenses(w io.Writer) error {
	ui, err := fs.ReadFile(web, "web/dist/licenses.txt")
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
	if opt.server.Assets, err = fs.Sub(web, "web/dist"); err != nil {
		return err
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	return serve(ctx, opt)
}
