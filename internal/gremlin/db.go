// Package gremlin reads and changes a graph on a Gremlin Server.
package gremlin

import (
	"crypto/tls"
	"fmt"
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
}

// DB is a lazily opened connection that is replaced when it breaks, so the
// viewer can start before the database and survive its restarts.
type DB struct {
	cfg Config

	mu   sync.Mutex
	conn *gremlingo.DriverRemoteConnection
	tx   *bool // whether the graph supports transactions; nil until known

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
	if db.cfg.Username == "" {
		return &gremlingo.AuthInfo{}
	}
	return gremlingo.BasicAuthInfo(db.cfg.Username, db.cfg.Password)
}

func (db *DB) tls() *tls.Config {
	return &tls.Config{InsecureSkipVerify: db.cfg.SkipTLSVerify} //nolint:gosec // opt-in flag for self-signed certificates
}

func (db *DB) connect() (*gremlingo.DriverRemoteConnection, error) {
	db.mu.Lock()
	defer db.mu.Unlock()
	if db.conn != nil {
		return db.conn, nil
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

// Close ends the connection.
func (db *DB) Close() {
	db.mu.Lock()
	defer db.mu.Unlock()
	if db.conn != nil {
		db.conn.Close()
		db.conn = nil
	}
}
