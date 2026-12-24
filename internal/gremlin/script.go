package gremlin

import (
	"context"
	"errors"
	"fmt"
	"regexp"
	"time"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// ScriptResult is the outcome of a console query.
type ScriptResult struct {
	Items     []graph.Value `json:"items"`
	Total     int           `json:"total"`
	Truncated bool          `json:"truncated"`
	Millis    int64         `json:"millis"`
}

// parseOnly hands text to the parser of TinkerPop's own traversal language, which
// knows no other code. The text goes along as a value and is never part of a script.
const parseOnly = `new org.apache.tinkerpop.gremlin.jsr223.GremlinLangScriptEngine()
	.eval(traversal, new javax.script.SimpleBindings([g: g]))`

// traversals has run take traversals and no other code.
func traversals(run submit) submit {
	return func(query string, opts *gremlingo.RequestOptionsBuilder, each func(any)) error {
		return run(parseOnly, opts.AddBinding("traversal", query), each)
	}
}

// parseToRead is parseOnly, with a g that refuses each step that changes the graph.
// UNTESTED ON NEPTUNE, which runs no code around a traversal.
const parseToRead = `new org.apache.tinkerpop.gremlin.jsr223.GremlinLangScriptEngine()
	.eval(traversal, new javax.script.SimpleBindings([g: g.withStrategies(
		org.apache.tinkerpop.gremlin.process.traversal.strategy.verification.ReadOnlyStrategy.instance())]))`

// notReading finds what ReadOnlyStrategy lets pass: io() reads and writes files on the
// server and fills the graph, call() runs a service, tx() opens a transaction, and withoutStrategies() takes the
// strategy away. In a text between quotes they do no harm, and are refused all the same.
var notReading = regexp.MustCompile(`\b(io|call|tx|withoutStrategies)\s*\(`)

// ErrNotReading refuses a query that may do more than read.
var ErrNotReading = errors.New("this query may only read")

// Read runs a traversal that may not change the graph. It keeps out mistakes, not
// attackers: for those, give the database user no right to write.
func (db *DB) Read(ctx context.Context, traversal string, limit int) (*ScriptResult, error) {
	if m := notReading.FindStringSubmatch(traversal); m != nil {
		return nil, fmt.Errorf("%w, and %s() can do more", ErrNotReading, m[1])
	}
	return db.collect(ctx, func(run submit) submit {
		return func(query string, opts *gremlingo.RequestOptionsBuilder, each func(any)) error {
			return run(parseToRead, opts.AddBinding("traversal", query), each)
		}
	}, traversal, limit)
}

// submit runs a Gremlin string and hands over each result. Its error is as the driver gave it.
type submit func(query string, opts *gremlingo.RequestOptionsBuilder, each func(any)) error

// scripts lets f run Gremlin strings. It uses its own connection, so a query with
// a huge result cannot hold up the rest of the viewer.
func scripts[T any](ctx context.Context, db *DB, f func(submit) (T, error)) (T, error) {
	client, err := gremlingo.NewClient(db.cfg.URL, func(s *gremlingo.ClientSettings) {
		s.TraversalSource = db.cfg.TraversalSource
		s.AuthInfo = db.auth()
		s.TlsConfig = db.tls()
		s.Logger = quietLogger{}
		s.ConnectionTimeout = 5 * time.Second
	})
	if err != nil {
		var zero T
		return zero, fmt.Errorf("%w: %w", ErrUnavailable, err)
	}
	return withTimeout(ctx, db.cfg.Timeout+5*time.Second, func(step func() error) (T, error) {
		defer client.Close()
		return f(func(query string, opts *gremlingo.RequestOptionsBuilder, each func(any)) error {
			if err := step(); err != nil {
				return err
			}
			rs, err := client.SubmitWithOptions(query, opts.SetEvaluationTimeout(int(db.cfg.Timeout.Milliseconds())).Create())
			if err != nil {
				return err
			}
			// To the end, whatever each does with it: the driver blocks if nobody reads.
			for r := range rs.Channel() {
				each(r.Data)
			}
			return rs.GetError()
		})
	})
}

// Script runs a Gremlin string: as Groovy, which can do anything that the server
// can, or else as a traversal.
func (db *DB) Script(ctx context.Context, query string, groovy bool, limit int) (*ScriptResult, error) {
	as := traversals
	if groovy {
		as = func(run submit) submit { return run }
	}
	return db.collect(ctx, as, query, limit)
}

// collect runs a query as something, and keeps up to limit results.
func (db *DB) collect(ctx context.Context, as func(submit) submit, query string, limit int) (*ScriptResult, error) {
	start := time.Now()
	return scripts(ctx, db, func(run submit) (*ScriptResult, error) {
		out := &ScriptResult{Items: []graph.Value{}}
		err := as(run)(query, new(gremlingo.RequestOptionsBuilder), func(v any) {
			if out.Total++; len(out.Items) < limit {
				out.Items = append(out.Items, graph.Encode(v))
			}
		})
		if err != nil {
			return nil, cleanError(err)
		}
		out.Truncated = out.Total > len(out.Items)
		out.Millis = time.Since(start).Milliseconds()
		return out, nil
	})
}
