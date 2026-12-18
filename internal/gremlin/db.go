// Package gremlin reads and changes a graph on a Gremlin Server.
package gremlin

import (
	"crypto/tls"
	"fmt"
	"net/http"
	"sync"
	"time"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"
)

// Config says how to reach the Gremlin endpoint.
type Config struct {
	URL             string
	TraversalSource string
	Username        string
	Password        string
	SkipTLSVerify   bool
	Timeout         time.Duration
	// Header, if set, gives the headers of each new connection's handshake. It is
	// called for every connection, so it can sign each one (Neptune's IAM auth).
	Header func() http.Header
	// TLS, if set, is used instead of the default, and SkipTLSVerify is ignored.
	TLS *tls.Config
}

// DB is a lazily opened connection that is replaced when it breaks, so the
// viewer can start before the database and survive its restarts.
type DB struct {
	cfg Config

	mu   sync.Mutex
	conn *gremlingo.DriverRemoteConnection
	tx   *bool // whether the graph supports transactions; nil until known
	shut bool  // Close was called: connect no more

	unreadable []any // property keys with values the driver cannot read, see unreadable.go
	foundAt    time.Time

	txMu sync.Mutex // the driver's session bookkeeping is not safe for concurrent use

	beforeSave func() // for tests: runs between reading an element and saving an edit of it
}

// New returns a DB. It does not connect.
func New(cfg Config) *DB { return &DB{cfg: cfg} }

type quietLogger struct{}

func (quietLogger) Log(gremlingo.LogVerbosity, ...any)          {}
func (quietLogger) Logf(gremlingo.LogVerbosity, string, ...any) {}

func (db *DB) auth() gremlingo.AuthInfoProvider {
	if db.cfg.Header != nil {
		return headerAuth{db.cfg}
	}
	if db.cfg.Username == "" {
		return &gremlingo.AuthInfo{}
	}
	return gremlingo.BasicAuthInfo(db.cfg.Username, db.cfg.Password)
}

// headerAuth asks Config.Header for the headers of each connection as it opens.
type headerAuth struct{ cfg Config }

func (a headerAuth) GetHeader() http.Header { return a.cfg.Header() }

func (a headerAuth) GetBasicAuth() (ok bool, username, password string) {
	return a.cfg.Username != "", a.cfg.Username, a.cfg.Password
}

func (db *DB) tls() *tls.Config {
	if db.cfg.TLS != nil {
		return db.cfg.TLS.Clone()
	}
	return &tls.Config{InsecureSkipVerify: db.cfg.SkipTLSVerify} //nolint:gosec // opt-in flag for self-signed certificates
}

func (db *DB) connect() (*gremlingo.DriverRemoteConnection, error) {
	db.mu.Lock()
	defer db.mu.Unlock()
	if db.conn != nil {
		return db.conn, nil
	}
	if db.shut {
		return nil, fmt.Errorf("%w: the viewer was closed", ErrUnavailable)
	}
	conn, err := gremlingo.NewDriverRemoteConnection(db.cfg.URL, func(s *gremlingo.DriverRemoteConnectionSettings) {
		s.TraversalSource = db.cfg.TraversalSource
		s.AuthInfo = db.auth()
		s.TlsConfig = db.tls()
		s.Logger = quietLogger{}
		s.ConnectionTimeout = 5 * time.Second
	})
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	db.conn = conn
	return conn, nil
}

func (db *DB) drop(conn *gremlingo.DriverRemoteConnection) {
	db.mu.Lock()
	defer db.mu.Unlock()
	if db.conn == conn {
		db.conn, db.tx, db.unreadable = nil, nil, nil
		go conn.Close()
	}
}

// Close ends the connection, and opens no other.
func (db *DB) Close() {
	db.mu.Lock()
	defer db.mu.Unlock()
	db.shut = true
	if db.conn != nil {
		db.conn.Close()
		db.conn = nil
	}
}
