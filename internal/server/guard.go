package server

import (
	"errors"
	"fmt"
	"net"
	"net/http"
	"strings"
)

// guard refuses requests that reach us under an unknown name. The viewer has no
// login, so without this any website could point its own domain at 127.0.0.1 and
// drive the graph through the visitor's browser (DNS rebinding).
func (s *server) guard(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !s.hostAllowed(r.Host) {
			s.fail(w, http.StatusForbidden, fmt.Errorf("host %q is not allowed: start graph-traverser with -allow-host to accept it", r.Host))
			return
		}
		h := w.Header()
		h.Set("Content-Security-Policy", "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Cache-Control", "no-cache")
		next.ServeHTTP(w, r)
	})
}

func (s *server) hostAllowed(hostport string) bool {
	host := hostport
	if h, _, err := net.SplitHostPort(hostport); err == nil {
		host = h
	}
	host = strings.ToLower(strings.TrimSuffix(strings.Trim(host, "[]"), "."))
	// IP addresses and names without a dot (localhost, Docker services) cannot
	// be registered by an outsider.
	if net.ParseIP(host) != nil || host != "" && !strings.Contains(host, ".") || strings.HasSuffix(host, ".localhost") {
		return true
	}
	for _, a := range s.AllowedHosts {
		if a == "*" || strings.EqualFold(a, host) {
			return true
		}
	}
	return false
}

// may says whether this request may take action: whether ReadOnly, Console and
// Allow let it. Every action but edit needs edit as well.
func (s *server) may(r *http.Request, action string) bool {
	if s.ReadOnly || action == ActionConsole && s.Console == ConsoleOff {
		return false
	}
	if s.Allow == nil {
		return true
	}
	return s.Allow(r, ActionEdit) && (action == ActionEdit || s.Allow(r, action))
}

func (s *server) writes(action string, next http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if s.ReadOnly {
			s.fail(w, http.StatusForbidden, errors.New("this viewer is read-only"))
			return
		}
		if action == ActionConsole && s.Console == ConsoleOff {
			s.fail(w, http.StatusForbidden, errConsoleOff)
			return
		}
		if !s.may(r, action) {
			s.fail(w, http.StatusForbidden, fmt.Errorf("you may not %s here", verbs[action]))
			return
		}
		// Readers must see what was written once they can know of it: from the
		// first byte of the answer.
		n := &noting{ResponseWriter: w, note: s.watch.wrote}
		next(n, r)
		n.first() // an answer with nothing in it
	}
}

var verbs = map[string]string{
	ActionEdit:     "change the graph",
	ActionImport:   "import files",
	ActionGenerate: "generate test data",
	ActionConsole:  "use the console",
}

// noting calls note once, before the first byte of an answer goes out. Also
// for an answer that refuses the request: a failed import may have changed part.
type noting struct {
	http.ResponseWriter
	note    func()
	started bool
}

func (n *noting) WriteHeader(code int) {
	n.first()
	n.ResponseWriter.WriteHeader(code)
}

func (n *noting) Write(b []byte) (int, error) {
	n.first()
	return n.ResponseWriter.Write(b)
}

func (n *noting) first() {
	if !n.started {
		n.started = true
		n.note()
	}
}

// Unwrap lets http.ResponseController reach the writer below.
func (n *noting) Unwrap() http.ResponseWriter { return n.ResponseWriter }
