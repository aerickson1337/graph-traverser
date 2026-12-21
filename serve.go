package main

import (
	"context"
	"fmt"
	"log/slog"
	"net"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"syscall"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/gremlin"
	"github.com/aerickson1337/graph-traverser/internal/server"
)

// serve runs until ctx ends, the server fails, or the command exits.
func serve(ctx context.Context, opt *options) error {
	db := gremlin.New(opt.db)
	defer db.Close()
	handler, err := server.New(db, opt.server)
	if err != nil {
		return err
	}
	ln, err := new(net.ListenConfig).Listen(ctx, "tcp", opt.listen)
	if err != nil {
		return err
	}
	srv := &http.Server{ReadHeaderTimeout: 10 * time.Second, Handler: handler}
	srv.RegisterOnShutdown(handler.LetGo)              // or Shutdown waits for them
	defer func() { handler.LetGo(); handler.Wait() }() // before db.Close: no read under way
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

func redact(s string) string {
	u, err := url.Parse(s)
	if err != nil {
		return "?"
	}
	u.User, u.RawQuery = nil, ""
	return u.String()
}

// healthAddress is where a viewer with this -listen answers on this host.
func healthAddress(listen string) (string, error) {
	host, port, err := net.SplitHostPort(listen)
	if err != nil {
		return "", err
	}
	if ip := net.ParseIP(host); host == "" || (ip != nil && ip.IsUnspecified()) {
		host = "127.0.0.1"
	}
	return net.JoinHostPort(host, port), nil
}

func healthcheck(listen string) error {
	address, err := healthAddress(listen)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, "http://"+address+"/healthz", http.NoBody)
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
