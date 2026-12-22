package gremlin

import (
	"context"
	"errors"
	"fmt"
	"time"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"
)

const busyRetries = 5

type source = gremlingo.GraphTraversalSource

// session is what a piece of work gets to query with.
type session struct {
	g    *source
	text []any        // property keys to read as text where needed, see unreadable.go
	step func() error // call between the steps of long work: it resets the clock, or says to stop
}

// read runs f. It tries again once on a fresh connection if the old one broke, a
// few times if somebody changes the graph meanwhile, and once more if the graph turns out to hold values that the driver cannot read.
func read[T any](ctx context.Context, db *DB, f func(*session) (T, error)) (T, error) {
	v, err := write(ctx, db, f)
	if errors.Is(err, ErrUnavailable) {
		v, err = write(ctx, db, f)
	}
	for n := 0; n < busyRetries && errors.Is(err, ErrBusy); n++ {
		v, err = write(ctx, db, f)
	}
	if isUnreadable(err) && db.findUnreadable(ctx) {
		return write(ctx, db, f)
	}
	return v, err
}

// write runs f once. A write is never repeated, because a connection that broke
// midway does not say whether the change was made.
func write[T any](ctx context.Context, db *DB, f func(*session) (T, error)) (T, error) {
	conn, err := db.connect()
	if err != nil {
		var zero T
		return zero, err
	}
	v, err := withTimeout(ctx, db.cfg.Timeout+5*time.Second, func(step func() error) (T, error) {
		return f(&session{gremlingo.Traversal_().WithRemote(conn), db.textKeys(), step})
	})
	if isConnectionError(err) {
		db.drop(conn)
		return v, fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	if isCollision(err) {
		return v, ErrBusy
	}
	return v, cleanError(err)
}

// run is write for work without a result.
func run(ctx context.Context, db *DB, f func(*session) error) error {
	_, err := write(ctx, db, func(s *session) (struct{}, error) { return struct{}{}, f(s) })
	return err
}

// withTimeout gives up on f when it, or one step of it, takes longer than timeout.
// The driver cannot be interrupted, so f may still be running after that. Work of
// several steps learns from step that it must not go on.
func withTimeout[T any](ctx context.Context, timeout time.Duration, f func(step func() error) (T, error)) (T, error) {
	ctx, cancel := context.WithCancelCause(ctx)
	defer cancel(nil)
	late := fmt.Errorf("%w after %s. A change that was under way may still be made", ErrTimeout, timeout)
	clock := time.AfterFunc(timeout, func() { cancel(late) })
	defer clock.Stop()
	step := func() error {
		// If the clock cannot be stopped it has gone off, and f has been given up on.
		if ctx.Err() != nil || !clock.Stop() {
			return late
		}
		clock.Reset(timeout)
		return nil
	}
	type result struct {
		v   T
		err error
	}
	done := make(chan result, 1)
	go func() {
		v, err := f(step)
		done <- result{v, err}
	}()
	select {
	case r := <-done:
		return r.v, r.err
	case <-ctx.Done():
		var zero T
		return zero, context.Cause(ctx)
	}
}

// Check reports whether the graph can be read at all: the server may be there and
// not know the traversal source.
func (db *DB) Check(ctx context.Context) error {
	_, err := read(ctx, db, func(s *session) (struct{}, error) {
		_, err := s.g.V().Limit(1).Count().ToList()
		return struct{}{}, err
	})
	if errors.Is(err, ErrBusy) {
		return nil
	}
	return err
}

// Transactions reports whether several writes can be made as one.
func (db *DB) Transactions(ctx context.Context) (bool, error) {
	db.mu.Lock()
	known := db.tx
	db.mu.Unlock()
	if known != nil {
		return *known, nil
	}
	ok, err := read(ctx, db, func(s *session) (bool, error) {
		err := db.inTx(s.g, func(g *source) error {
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

func (db *DB) inTx(g *source, f func(*source) error) error {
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
