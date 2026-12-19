// Command graph-admin is a small admin service with graph-traverser inside it,
// under /tools/graph/, behind a login, with what each role may do.
package main

import (
	"context"
	"errors"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/aerickson1337/graph-traverser/viewer"
)

func main() {
	v, err := viewer.New(viewer.Options{
		URL:     "ws://localhost:8182/gremlin",
		Caption: "name",
		Console: viewer.ConsoleTraversals,
		Policy:  viewer.PolicyFunc(allow),
	})
	if err != nil {
		log.Fatal(err)
	}
	defer v.Close() // if something fails before Shutdown

	mux := http.NewServeMux()
	mux.Handle("/tools/graph/", http.StripPrefix("/tools/graph", loggedIn(v)))
	mux.HandleFunc("GET /login", login)

	srv := &http.Server{Addr: "127.0.0.1:8080", Handler: mux, ReadHeaderTimeout: 10 * time.Second}
	stopped := make(chan struct{})
	go stopOnSignal(srv, v, stopped)
	log.Print("open http://127.0.0.1:8080/login?role=editor")
	if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		log.Print(err)
		return
	}
	<-stopped // ListenAndServe returns as soon as Shutdown starts: wait for it to end
}

// allow says what each role may do. Everyone who is logged in may read.
func allow(r *http.Request, a viewer.Action) bool {
	switch role(r) {
	case "admin":
		return true // edit, import, generate test data, and the console
	case "editor":
		return a == viewer.Edit
	default:
		return false // a reader
	}
}

// role stands in for your own login: here, whatever the role cookie says.
func role(r *http.Request) string {
	c, err := r.Cookie("role")
	if err != nil {
		return ""
	}
	return c.Value
}

// login sets the role cookie, as your own login would set a session.
func login(w http.ResponseWriter, r *http.Request) {
	http.SetCookie(w, &http.Cookie{Name: "role", Value: r.URL.Query().Get("role"), Path: "/", HttpOnly: true, SameSite: http.SameSiteLaxMode})
	http.Redirect(w, r, "/tools/graph/", http.StatusSeeOther)
}

// loggedIn lets in only those who are logged in.
func loggedIn(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if role(r) == "" {
			http.Error(w, "log in first: /login?role=reader, editor or admin", http.StatusUnauthorized)
			return
		}
		next.ServeHTTP(w, r)
	})
}

// stopOnSignal shuts down on Ctrl+C: the viewer first, then the server. It closes
// stopped when both are done.
func stopOnSignal(srv *http.Server, v *viewer.Viewer, stopped chan<- struct{}) {
	defer close(stopped)
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	<-ctx.Done()
	shut, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = v.Shutdown(shut) // answers the requests it holds open, which would keep srv waiting
	_ = srv.Shutdown(shut)
}
