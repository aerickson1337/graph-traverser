package gremlin

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	gremlingo "github.com/apache/tinkerpop/gremlin-go/v3/driver"

	"github.com/aerickson1337/graph-traverser/internal/graph"
)

// ViewReader reads one view again and again. It is not for concurrent use.
type ViewReader struct {
	DB    *DB
	View  *graph.View
	Limit int // most vertices
	// NoGroovy has it run traversals and no other code, for a view that is not the operator's.
	NoGroovy bool

	forms    map[string]form // of each start, once something was found there
	literals bool            // the server takes no parameters
}

// form is what a start traversal gives, which cannot be told from its text.
type form struct {
	edges bool
	time  func(time.Time) any // a time as the property has it, to compare the two; nil for a view without one
	date  bool                // it is a date, which time gives as text
}

// Read reads what the view gives for this far back, the newest first. 0 is for a
// view without a time.
func (r *ViewReader) Read(ctx context.Context, back time.Duration) (*graph.Reading, error) {
	out := &graph.Reading{}
	if back > 0 {
		out.Since = time.Now().Add(-back)
	}
	rows, err := r.rows(ctx, out.Since)
	for n := 0; n < busyRetries && isCollision(err); n++ {
		rows, err = r.rows(ctx, out.Since)
	}
	if err != nil {
		return nil, r.explain(err)
	}
	ids, more := r.fill(out, rows)
	if out.All, err = r.DB.these(ctx, ids, more); err != nil {
		return nil, err
	}
	recent := map[string]bool{}
	for _, o := range out.Origins {
		recent[o.Edge] = true
	}
	out.All.Edges = graph.Recent(out.Origins, recent, out.All.Edges)
	if more && back > 0 && len(out.Origins) > 0 {
		out.All.Since = out.Origins[len(out.Origins)-1].At.UTC().Format(time.RFC3339)
	}
	return out, nil
}

func (r *ViewReader) explain(err error) error {
	switch {
	case isConnectionError(err):
		return fmt.Errorf("%w: %w", ErrUnavailable, err)
	case isCollision(err):
		return ErrBusy
	}
	if r.View.Name == "" {
		return fmt.Errorf("this view: %w", cleanError(err))
	}
	return fmt.Errorf("the view %q: %w", r.View.Name, cleanError(err))
}

// these reads the vertices with these ids and the edges among them.
func (db *DB) these(ctx context.Context, ids []any, truncated bool) (*graph.Snapshot, error) {
	return read(ctx, db, func(s *session) (*graph.Snapshot, error) {
		if len(ids) == 0 { // g.V() without ids would mean every vertex
			return snapshot(nil, nil, truncated), nil
		}
		vertices, err := s.vertices(s.g.V(ids...).Dedup())
		if err != nil {
			return nil, err
		}
		return edgesAmong(s, vertices, truncated)
	})
}

// row is an origin as it was read.
type row struct {
	graph.Origin
	ids []any
}

// rows finds what the view starts from, and the ids of the vertices to show for it.
func (r *ViewReader) rows(ctx context.Context, since time.Time) ([]row, error) {
	return scripts(ctx, r.DB, func(run submit) ([]row, error) {
		if r.NoGroovy {
			run = traversals(run)
		}
		var rows []row
		for _, start := range r.View.Start {
			some, err := r.rowsOf(run, start, since)
			if err != nil {
				return nil, err
			}
			rows = append(rows, some...)
		}
		return rows, nil
	})
}

func (r *ViewReader) rowsOf(run submit, start string, since time.Time) ([]row, error) {
	f, ok, err := r.form(run, start)
	if err != nil || !ok {
		return nil, err
	}
	got, err := r.ask(run, start, f, since)
	if err != nil {
		return nil, err
	}
	rows := make([]row, len(got))
	for i, v := range got {
		if rows[i], err = toRow(v, f); err != nil {
			return nil, err
		}
	}
	return rows, nil
}

const sinceParam = "since"

// ask runs the query of a start. The time goes along as a parameter, so that the text
// is the same each time: Gremlin Server compiles every text it has not seen, and keeps
// that for good, which over days of a read every few seconds would fill its memory.
// Neptune takes no parameters, and compiles nothing. UNTESTED ON NEPTUNE.
func (r *ViewReader) ask(run submit, start string, f form, since time.Time) ([]any, error) {
	if f.time == nil {
		return all(run, r.query(start, f, ""))
	}
	at := f.time(since)
	if !r.NoGroovy && !r.literals { // what takes traversals only gets the text as a parameter anyway
		got, err := all(func(query string, opts *gremlingo.RequestOptionsBuilder, each func(any)) error {
			return run(query, opts.AddBinding(sinceParam, at), each)
		}, r.query(start, f, sinceParam))
		if !refused(err) {
			return got, err
		}
	}
	got, err := all(run, r.query(start, f, literal(at)))
	r.literals = r.literals || err == nil && !r.NoGroovy
	return got, err
}

// refused says whether the server took a query for a wrong one, and did not just fail to answer it.
func refused(err error) bool {
	return err != nil && !isConnectionError(err) && !isCollision(err) && !errors.Is(cleanError(err), ErrTimeout)
}

// literal writes a text or a whole number in Gremlin.
func literal(v any) string {
	if text, ok := v.(string); ok {
		return quoted(text)
	}
	return fmt.Sprintf("%dL", v)
}

// all runs a query and returns everything it gave.
func all(run submit, query string) (got []any, err error) {
	err = run(query, new(gremlingo.RequestOptionsBuilder), func(v any) { got = append(got, v) })
	return got, err
}

// fill takes the newest rows, as many as fit the limit, into out. It returns the
// ids of their vertices, and whether there are more rows.
func (r *ViewReader) fill(out *graph.Reading, rows []row) (ids []any, more bool) {
	// Each start came in this order. Stable, since all times are 0 for a view without one.
	slices.SortStableFunc(rows, func(a, b row) int { return b.At.Compare(a.At) })
	known := map[string]bool{}
	for _, one := range rows {
		var added []any
		for i, key := range one.Vertices {
			if !known[key] && !slices.ContainsFunc(added, func(id any) bool { return graph.Key(id) == key }) {
				added = append(added, one.ids[i])
			}
		}
		// One that does not fit is left out with all that came with it, unless it is the first.
		if full := len(ids)+len(added) > r.Limit; full && len(ids) > 0 {
			out.Left = one.At
			return ids, true
		} else if full {
			added, more, out.Left = added[:r.Limit], true, one.At
		}
		for _, id := range added {
			known[graph.Key(id)] = true
		}
		ids = append(ids, added...)
		out.Origins = append(out.Origins, one.Origin)
	}
	return ids, more
}

// readOnly keeps a mistake in a view from changing the graph every few seconds.
// UNTESTED ON NEPTUNE, as all queries here.
func readOnly(start string) string {
	return "g.withStrategies(ReadOnlyStrategy)." + strings.TrimPrefix(start, "g.")
}

// form looks at one thing the start gives, unless it is known. ok is false if there is none.
func (r *ViewReader) form(run submit, start string) (f form, ok bool, err error) {
	if f, ok = r.forms[start]; ok {
		return f, true, nil
	}
	q := readOnly(start)
	if r.View.Time != "" {
		q += ".has(" + quoted(r.View.Time) + ").limit(1).union(__.identity(), __.values(" + quoted(r.View.Time) + "))"
	} else {
		q += ".limit(1)"
	}
	got, err := all(run, q)
	if err != nil || len(got) == 0 {
		return f, false, err
	}
	if f, err = r.formOf(got); err != nil {
		return f, false, fmt.Errorf("%s %w", start, err)
	}
	if r.forms == nil {
		r.forms = map[string]form{}
	}
	r.forms[start] = f
	return f, true, nil
}

// formOf tells the form from one thing that a start gave, and its time if the view has one.
func (r *ViewReader) formOf(got []any) (f form, err error) {
	switch got[0].(type) {
	case *gremlingo.Vertex:
	case *gremlingo.Edge:
		f.edges = true
	default:
		return f, errors.New("gives neither vertices nor edges")
	}
	if r.View.Time == "" {
		return f, nil
	}
	if len(got) < 2 {
		return f, fmt.Errorf("gives something whose %s could not be read", r.View.Time)
	}
	if f.time, f.date, err = timeLike(got[1]); err != nil {
		return f, fmt.Errorf("gives a %s that is no time: %w", r.View.Time, err)
	}
	return f, nil
}

// query asks for the origins from a time on, which since is in Gremlin, each with the
// vertices that go with it.
func (r *ViewReader) query(start string, f form, since string) string {
	q := readOnly(start)
	key := quoted(r.View.Time)
	if f.date {
		since = "datetime(" + since + ")"
	}
	if r.View.Time != "" {
		q += ".has(" + key + ", gte(" + since + ")).order().by(" + key + ", desc)"
	}
	own := "__.identity()"
	if f.edges {
		own = "__.bothV()"
	}
	if edges := r.View.Edges; edges != "" {
		if !strings.HasPrefix(edges, "__.") {
			edges = "__." + edges // some steps, such as in(), are words of Groovy's own
		}
		if f.edges {
			own += ".union(__.identity(), " + edges + ")"
		} else {
			own = "__.union(__.identity(), " + edges + ")"
		}
	}
	// One more than fits, to know whether there are more.
	q += fmt.Sprintf(".dedup().limit(%d).project('id', 'at', 'with').by(__.id())", r.Limit+1)
	if r.View.Time != "" {
		q += ".by(__.values(" + key + "))"
	} else {
		q += ".by(__.constant(0))"
	}
	return q + fmt.Sprintf(".by(%s.dedup().limit(%d).id().fold())", own, r.Limit+1)
}

func toRow(v any, f form) (row, error) {
	m, ok := v.(map[any]any)
	if !ok {
		return row{}, fmt.Errorf("unexpected form %T", v)
	}
	out := row{}
	if f.edges {
		out.Edge = graph.Key(m["id"])
	}
	if f.time != nil {
		if out.At, ok = toTime(m["at"]); !ok {
			return row{}, fmt.Errorf("%v is not a time", m["at"])
		}
	}
	out.ids, _ = m["with"].([]any)
	for _, id := range out.ids {
		out.Vertices = append(out.Vertices, graph.Key(id))
	}
	return out, nil
}

// seconds is below any time of this century in milliseconds, and above any in seconds.
const seconds = 100_000_000_000

// timeLike returns how to give times as values such as this one, and whether it is a
// date. If not, it is a number of seconds or milliseconds since 1970, or text that
// starts with the year.
func timeLike(v any) (as func(time.Time) any, date bool, err error) {
	if _, ok := toTime(v); !ok {
		return nil, false, fmt.Errorf("%v is not a time", v)
	}
	text := func(t time.Time) any { return t.UTC().Format("2006-01-02T15:04:05Z") }
	switch v := v.(type) {
	case time.Time:
		return text, true, nil
	case string:
		return text, false, nil
	default:
		if n, _ := toInt(v); n < seconds {
			return func(t time.Time) any { return t.Unix() }, false, nil
		}
		return func(t time.Time) any { return t.UnixMilli() }, false, nil
	}
}

func toTime(v any) (time.Time, bool) {
	switch v := v.(type) {
	case time.Time:
		return v, true
	case string:
		for _, layout := range []string{time.RFC3339, "2006-01-02T15:04:05", time.DateTime, time.DateOnly} {
			if t, err := time.Parse(layout, v); err == nil {
				return t, true
			}
		}
		return time.Time{}, false
	}
	n, ok := toInt(v)
	if n < seconds {
		return time.Unix(n, 0), ok
	}
	return time.UnixMilli(n), ok
}

func toInt(v any) (int64, bool) {
	switch v := v.(type) {
	case int64:
		return v, true
	case int32:
		return int64(v), true
	case float64:
		return int64(v), true
	}
	return 0, false
}

// quoted writes text as a string in Gremlin.
func quoted(s string) string {
	return "'" + strings.NewReplacer(`\`, `\\`, `'`, `\'`, "\n", `\n`).Replace(s) + "'"
}

// Beyond adds vertices to base, with their edges to each other and to base: those
// with the given ids, and with expand set that vertex's neighbors, up to limit. It
// reads only what it adds. Base itself stays as it is, since others use it too.
func (db *DB) Beyond(ctx context.Context, base *graph.Snapshot, ids []any, expand any, limit int) (*graph.Snapshot, error) {
	return read(ctx, db, func(s *session) (*graph.Snapshot, error) {
		out := *base
		out.InView, out.Truncated = len(base.Vertices), false
		if expand != nil {
			near, cut, err := s.neighbors(expand, limit)
			if err != nil {
				return nil, err
			}
			ids, out.Truncated = slices.Concat(ids, near), cut
		}
		extra := unknown(base.Vertices, ids)
		if len(extra) == 0 {
			return &out, nil
		}
		added, err := s.vertices(s.g.V(extra...).Dedup())
		if err != nil || len(added) == 0 {
			return &out, err
		}
		out.Vertices = slices.Concat(base.Vertices, added)
		edges, err := s.edgesOf(added, out.Vertices)
		if err != nil {
			return nil, err
		}
		if room := max(0, maxEdges-len(base.Edges)); len(edges) > room {
			edges, out.EdgesCut = edges[:room], true
		}
		out.Edges = append(slices.Clip(base.Edges), graph.Between(out.Vertices, edges)...) // an empty list stays one: Concat would make it nil, and null for the page
		return &out, nil
	})
}

// edgesOf returns the edges that some vertices have to each other and to the rest of all.
func (s *session) edgesOf(some, all []*graph.Vertex) ([]*graph.Edge, error) {
	if err := s.step(); err != nil {
		return nil, err
	}
	// The set of all ends is made once, and then only the edges of these are looked at.
	// UNTESTED ON NEPTUNE, as in edgesAmong.
	return s.edges(s.g.V(graph.IDs(all)...).Aggregate("these").Limit(1).
		V(graph.IDs(some)...).BothE().Dedup().Where(anon.BothV().Where(gremlingo.P.Without("these")).Count().Is(0)).Limit(maxEdges + 1))
}

// neighbors returns the ids of a vertex and of its neighbors, up to limit, and whether there are more.
func (s *session) neighbors(of any, limit int) (ids []any, more bool, err error) {
	rows, err := s.g.V(of).Both().Dedup().Limit(limit + 1).Id().ToList()
	if err != nil {
		return nil, false, err
	}
	if more = len(rows) > limit; more {
		rows = rows[:limit]
	}
	ids = append(ids, of)
	for _, r := range rows {
		ids = append(ids, r.Data)
	}
	return ids, more, nil
}

// unknown returns the ids that are not of these vertices, each once.
func unknown(vertices []*graph.Vertex, ids []any) (out []any) {
	known := map[string]bool{}
	for _, v := range vertices {
		known[graph.Key(v.ID)] = true
	}
	for _, id := range ids {
		if key := graph.Key(id); !known[key] {
			known[key] = true
			out = append(out, id)
		}
	}
	return out
}
