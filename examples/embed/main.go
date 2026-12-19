// Command embed shows graph-traverser inside another Go program: mounted under
// /tools/graph/, behind the program's own login, with what each role may do.
// The e2e tests drive it too (test/e2e/embed.spec.js).
//
//	go run ./examples/embed -url ws://localhost:8182/gremlin
//
// Then open http://localhost:8080/tools/graph/. The "login" is a cookie named
// role (reader, editor or admin), to stand in for yours.
package main

import (
	"context"
	"errors"
	"flag"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/aerickson1337/graph-traverser/viewer"
)

func main() {
	url := flag.String("url", "ws://localhost:8182/gremlin", "the Gremlin endpoint")
	listen := flag.String("listen", "127.0.0.1:8080", "the address to serve on")
	flag.Parse()
	if err := run(*url, *listen); err != nil {
		log.Fatal(err)
	}
}

func run(url, listen string) error {
	v, err := viewer.New(viewer.Options{
		URL:     url,
		Console: viewer.ConsoleTraversals,
		Caption: "name",
		Policy: viewer.PolicyFunc(func(r *http.Request, a viewer.Action) bool {
			switch role(r) {
			case "admin":
				return true
			case "editor":
				return a == viewer.Edit
			default:
				return false
			}
		}),
	})
	if err != nil {
		return err
	}
	defer v.Close() // if something fails before Shutdown

	mux := http.NewServeMux()
	mux.Handle("/tools/graph/", http.StripPrefix("/tools/graph", loggedIn(v)))
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte("ok\n")) })

	srv := &http.Server{Addr: listen, Handler: mux, ReadHeaderTimeout: 10 * time.Second}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	stopped := make(chan struct{})
	go func() {
		defer close(stopped)
		<-ctx.Done()
		shut, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
		defer cancel()
		_ = v.Shutdown(shut) // first: the requests it holds would keep srv.Shutdown waiting
		_ = srv.Shutdown(shut)
	}()
	log.Printf("open http://%s/tools/graph/", listen)
	if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	<-stopped // ListenAndServe returns as soon as Shutdown starts
	return nil
}

// role stands in for your login: here, whatever the role cookie says.
func role(r *http.Request) string {
	c, err := r.Cookie("role")
	if err != nil {
		return ""
	}
	return c.Value
}

// loggedIn lets only people with a role in, as your own middleware would. It is
// also what stands against DNS rebinding: the viewer accepts any host name when
// embedded, and a page that points a name of its own here has none of the cookies.
func loggedIn(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if role(r) == "" {
			http.Error(w, "log in first", http.StatusUnauthorized)
			return
		}
		next.ServeHTTP(w, r)
	})
}
