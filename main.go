// Command graph-traverser serves a web UI to browse and edit a Gremlin graph.
package main

import (
	"context"
	"embed"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"os"
	"os/exec"
	"os/signal"
	"syscall"
)

//go:embed web
var web embed.FS

var version = "dev"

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
