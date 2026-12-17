package gremlin

import (
	"context"
	"fmt"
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

// Script runs a Gremlin string: as Groovy, which can do anything that the server
// can, or else as a traversal. It uses its own connection, so a query with a
// huge result cannot hold up the rest of the viewer.
func (db *DB) Script(ctx context.Context, query string, groovy bool, limit int) (*ScriptResult, error) {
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
	return withTimeout(ctx, db.cfg.Timeout+5*time.Second, func(func() error) (*ScriptResult, error) {
		defer client.Close()
		opts := new(gremlingo.RequestOptionsBuilder).SetEvaluationTimeout(int(db.cfg.Timeout.Milliseconds()))
		if !groovy {
			opts.AddBinding("traversal", query)
			query = parseOnly
		}
		rs, err := client.SubmitWithOptions(query, opts.Create())
		if err != nil {
			return nil, cleanError(err)
		}
		out := &ScriptResult{Items: []graph.Value{}}
		// Read to the end even past the limit: the driver blocks if nobody does.
		for r := range rs.Channel() {
			if out.Total++; len(out.Items) < limit {
				out.Items = append(out.Items, graph.Encode(r.Data))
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
