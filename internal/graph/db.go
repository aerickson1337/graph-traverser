package graph

import (
	"context"
	"crypto/tls"
	"errors"
	"fmt"
	"regexp"
	"strings"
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

	txMu sync.Mutex // the driver's session bookkeeping is not safe for concurrent use
}

// New returns a DB. It does not connect.
func New(cfg Config) *DB { return &DB{cfg: cfg} }

var (
	// ErrNotFound means the element no longer exists.
	ErrNotFound = errors.New("this element no longer exists")
	// ErrUnavailable means the Gremlin endpoint could not be reached.
	ErrUnavailable = errors.New("cannot reach the Gremlin server")
)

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
		db.conn, db.tx = nil, nil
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

// isConnectionError separates a broken connection from a query the server refused.
// The driver reports a refused query as E0502.
func isConnectionError(err error) bool {
	if err == nil || strings.Contains(err.Error(), "E0502") {
		return false
	}
	msg := strings.ToLower(err.Error())
	for _, s := range []string{"e010", "websocket", "eof", "broken pipe", "connection re", "closed network", "i/o timeout", "dial tcp"} {
		if strings.Contains(msg, s) {
			return true
		}
	}
	return false
}

var serverMessage = regexp.MustCompile(`(?s)'?\{code:\d+ message:(.*?) attributes:map\[`)

func cleanError(err error) error {
	if err == nil {
		return nil
	}
	if m := serverMessage.FindStringSubmatch(err.Error()); len(m) > 1 && strings.TrimSpace(m[1]) != "" {
		return errors.New(strings.TrimSpace(m[1]))
	}
	return err
}

func withTimeout[T any](ctx context.Context, timeout time.Duration, f func() (T, error)) (T, error) {
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	type result struct {
		v   T
		err error
	}
	done := make(chan result, 1)
	go func() {
		v, err := f()
		done <- result{v, err}
	}()
	select {
	case r := <-done:
		return r.v, r.err
	case <-ctx.Done():
		var zero T
		return zero, fmt.Errorf("no answer from the Gremlin server after %s", timeout)
	}
}

// read runs f and retries it once on a fresh connection if the old one broke.
func read[T any](ctx context.Context, db *DB, f func(*gremlingo.GraphTraversalSource) (T, error)) (T, error) {
	v, err := write(ctx, db, f)
	if errors.Is(err, ErrUnavailable) {
		return write(ctx, db, f)
	}
	return v, err
}

// write runs f once. A write is never retried, because a connection that broke
// midway does not say whether the change was made.
func write[T any](ctx context.Context, db *DB, f func(*gremlingo.GraphTraversalSource) (T, error)) (T, error) {
	conn, err := db.connect()
	if err != nil {
		var zero T
		return zero, err
	}
	v, err := withTimeout(ctx, db.cfg.Timeout+5*time.Second, func() (T, error) {
		return f(gremlingo.Traversal_().WithRemote(conn))
	})
	if isConnectionError(err) {
		db.drop(conn)
		return v, fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	return v, cleanError(err)
}

// Transactions reports whether several writes can be made as one.
func (db *DB) Transactions(ctx context.Context) (bool, error) {
	db.mu.Lock()
	known := db.tx
	db.mu.Unlock()
	if known != nil {
		return *known, nil
	}
	ok, err := read(ctx, db, func(g *gremlingo.GraphTraversalSource) (bool, error) {
		err := db.inTx(g, func(g *gremlingo.GraphTraversalSource) error {
			_, err := g.V().Limit(1).Count().ToList()
			return err
		})
		if isConnectionError(err) {
			return false, err
		}
		return err == nil, nil
	})
	if err == nil {
		db.mu.Lock()
		db.tx = &ok
		db.mu.Unlock()
	}
	return ok, err
}

func (db *DB) inTx(g *gremlingo.GraphTraversalSource, f func(*gremlingo.GraphTraversalSource) error) error {
	db.txMu.Lock()
	defer db.txMu.Unlock()
	tx := g.Tx()
	gtx, err := tx.Begin()
	if err != nil {
		return err
	}
	if err := f(gtx); err != nil {
		_ = tx.Rollback()
		return err
	}
	return tx.Commit()
}

// ScriptResult is the outcome of a console query.
type ScriptResult struct {
	Items     []Value `json:"items"`
	Total     int     `json:"total"`
	Truncated bool    `json:"truncated"`
	Millis    int64   `json:"millis"`
}

// Script runs a Gremlin string. It uses its own connection, so a query with a
// huge result cannot hold up the rest of the viewer.
func (db *DB) Script(ctx context.Context, query string, limit int) (*ScriptResult, error) {
	start := time.Now()
	client, err := gremlingo.NewClient(db.cfg.URL, func(s *gremlingo.ClientSettings) {
		s.TraversalSource = db.cfg.TraversalSource
		s.AuthInfo = db.auth()
		s.TlsConfig = db.tls()
		s.Logger = quietLogger{}
		s.ConnectionTimeout = 5 * time.Second
	})
	if err != nil {
		return nil, fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	return withTimeout(ctx, db.cfg.Timeout+5*time.Second, func() (*ScriptResult, error) {
		defer client.Close()
		opts := new(gremlingo.RequestOptionsBuilder).SetEvaluationTimeout(int(db.cfg.Timeout.Milliseconds())).Create()
		rs, err := client.SubmitWithOptions(query, opts)
		if err != nil {
			return nil, cleanError(err)
		}
		out := &ScriptResult{Items: []Value{}}
		// Read to the end even past the limit: the driver blocks if nobody does.
		for r := range rs.Channel() {
			if out.Total++; len(out.Items) < limit {
				out.Items = append(out.Items, Encode(r.Data))
			}
		}
		if err := rs.GetError(); err != nil {
			return nil, cleanError(err)
		}
		out.Truncated = out.Total > len(out.Items)
		out.Millis = time.Since(start).Milliseconds()
		return out, nil
	})
}
