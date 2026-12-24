package main

import (
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"
	"os/exec"
	"os/signal"
	"slices"
	"strings"
	"syscall"

	"github.com/google/uuid"

	"github.com/aerickson1337/graph-traverser/internal/graph"
	"github.com/aerickson1337/graph-traverser/internal/gremlin"
	"github.com/aerickson1337/graph-traverser/internal/inspect"
)

// looking is what the commands that look into a graph are given.
type looking struct {
	db      *gremlin.DB
	args    []string // the words that are not flags
	command []string // what comes after --
	out     io.Writer

	json, write bool
	readOnly    bool // it refuses write
	most        int
	save, since string
	keys        string
}

type lookCommand struct {
	usage, about string
	most         int // the default of -max
	run          func(context.Context, *looking) error
}

const sampled = 2000 // elements of each label that a schema looks at

// lookCommands are the commands, by name. A function, since what they run asks for them too.
func lookCommands() map[string]lookCommand {
	return map[string]lookCommand{
		"schema":  {"schema [flags]", schemaHelp, sampled, showSchema},
		"find":    {"find [flags] words or key:value ...", findHelp, 20, find},
		"check":   {"check [flags]", checkHelp, 10, check},
		"show":    {"show [flags] id", showHelp, 200, show},
		"query":   {"query [flags] \"g.V()...\"", queryHelp, 50, query},
		"changes": {"changes [flags] -- command ...", changesHelp, 100, changes},
	}
}

const (
	schemaHelp = `Prints the labels of the graph, their properties with types, and the edges between them.

Compare the names, types and edge directions with your code. Gremlin gives no error
when one of them is wrong. The result is empty.`

	findHelp = `Prints the vertices and edges that match every argument. A word can be in the label, the
id, or the name or value of a property. key:value finds a part of a value, and
key:=value finds the whole value. "key:>value" and "key:<value" compare. You can use
label and id as keys.

  graph-traverser find alfreds
  graph-traverser find label:order shipCity:Berlin "freight:>100" -keys name,freight

This link opens the same search in the viewer. Write %20 for a space and %3E for >.

  http://localhost:8183/#find=label:order%20freight:%3E100`

	checkHelp = `Prints possible mistakes in the data, with the ids of the elements:

  a property with more than one type
  text that starts or ends with a space
  an edge in the opposite direction to most edges of its label
  names that differ only in upper and lower case, _, - or spaces
  a property that at most one in a hundred elements of a label lacks

It does not change the graph. Ask the owner of the data before you repair it.`

	showHelp = `Prints a vertex with all its properties and its neighbors. It tries the id as a number,
as a UUID and as text.

This link opens the vertex in the viewer.

  http://localhost:8183/#id=1037`

	queryHelp = `Prints each result of a traversal on a line, as JSON. It accepts one Gremlin traversal,
without closures, variables or other Groovy code.

  graph-traverser query "g.V().hasLabel('order').groupCount().by('shipCity')"

If the result is empty, it prints the names and values that the graph does not have. If
it prints none, check the direction of the edges. An empty result can also be correct.

Write each value and id with its type:

  5 int    5L long    2.5d double    2.5M bigdecimal    '5' text
  datetime('2026-01-31T00:00:00Z') date

It only reads the graph. Add -write to let the traversal change it. You cannot undo a
change.`

	changesHelp = `Runs a command for real, and then prints what changed in the graph. This includes
changes by other programs at the same time. The exit code is that of the command.

  graph-traverser changes -- go test ./store

  +  added
  ~  changed
  -  removed
  !  a possible mistake, because it differs from the rest of the graph

A result without ! can still be wrong. Compare it with what the command must do. Check
also that nothing is missing, such as an edge.

To compare two moments, use -save and then -since, without a command. It reads the
whole graph, and refuses more than 100,000 elements.`
)

func isLookCommand(name string) bool { return lookCommands()[name].run != nil }

// lookIn finds the command that looks into a graph, and what else was said. The flags may
// stand before it, as in -url ws://host/gremlin schema. After -- it is a program to run.
func lookIn(args []string) (name string, rest []string) {
	if len(args) == 2 && args[0] == "help" && isLookCommand(args[1]) {
		return args[1], []string{"-h"}
	}
	fl := flag.NewFlagSet("", flag.ContinueOnError) // all flags of all these commands
	lookFlags(fl, &looking{}, &gremlin.Config{})
	for command := range lookCommands() {
		own := flag.NewFlagSet("", flag.ContinueOnError)
		(&looking{}).ownFlags(own, command, 1)
		own.VisitAll(func(f *flag.Flag) {
			if fl.Lookup(f.Name) == nil {
				fl.Var(f.Value, f.Name, f.Usage)
			}
		})
	}
	if parse(fl, args, "") != nil || !isLookCommand(fl.Arg(0)) {
		return "", nil
	}
	before := args[:len(args)-fl.NArg()]
	if len(before) > 0 && before[len(before)-1] == "--" {
		return "", nil
	}
	return fl.Arg(0), slices.Concat(before, fl.Args()[1:])
}

// lookFlags are the flags that all these commands have, and that have a variable.
func lookFlags(fl *flag.FlagSet, l *looking, cfg *gremlin.Config) {
	connectionFlags(fl, cfg)
	fl.BoolVar(&l.readOnly, "read-only", false, "refuse -write")
}

func parseLook(name string, args []string) (*looking, *gremlin.Config, error) {
	c := lookCommands()[name]
	l, cfg := &looking{}, &gremlin.Config{}
	if i := slices.Index(args, "--"); i >= 0 {
		args, l.command = args[:i], args[i+1:]
	}
	fl := flag.NewFlagSet(name, flag.ContinueOnError)
	own := flag.NewFlagSet(name, flag.ContinueOnError) // the flags but for those of the connection, for the help
	lookFlags(fl, l, cfg)
	if err := fromEnvironment(fl); err != nil {
		return nil, nil, err
	}
	l.ownFlags(own, name, c.most)
	own.VisitAll(func(f *flag.Flag) { fl.Var(f.Value, f.Name, f.Usage) })
	// The flag package stops at the first word. People and agents put flags anywhere.
	for len(args) > 0 {
		if err := parse(fl, args, "graph-traverser "+name+" -h"); err != nil {
			if errors.Is(err, flag.ErrHelp) {
				own.SetOutput(os.Stdout)
				_, _ = fmt.Fprintf(os.Stdout, "graph-traverser %s\n\n%s\n\n", c.usage, c.about)
				own.PrintDefaults()
				_, _ = fmt.Fprint(os.Stdout, connectionHelp)
			}
			return nil, nil, err
		}
		if args = fl.Args(); len(args) > 0 {
			l.args, args = append(l.args, args[0]), args[1:]
		}
	}
	if err := l.sensible(name); err != nil {
		return nil, nil, err
	}
	var err error
	cfg.URL, err = gremlinURL(cfg.URL, false)
	cfg.Password = os.Getenv("GRAPH_TRAVERSER_PASSWORD")
	return l, cfg, err
}

func (l *looking) sensible(name string) error {
	switch {
	case l.most < 1:
		return errors.New("-max must be at least 1")
	case l.write && l.readOnly:
		return errors.New("-write is refused, because -read-only or GRAPH_TRAVERSER_READ_ONLY is set")
	case len(l.args) > 0 && (name == "schema" || name == "check"):
		return fmt.Errorf("%s is about the whole graph, and takes no %q", name, l.args[0])
	case len(l.command) > 0 && name != "changes":
		return fmt.Errorf("%s runs no command. Only changes takes one after --", name)
	}
	return nil
}

const connectionHelp = `
Where the graph is: -url (or GRAPH_TRAVERSER_URL, default ws://localhost:8182/gremlin) and
-source (or GRAPH_TRAVERSER_SOURCE, default g). Also -username, -query-timeout and
-skip-tls-verify, as for the viewer, and GRAPH_TRAVERSER_PASSWORD. -read-only (or
GRAPH_TRAVERSER_READ_ONLY) refuses -write.
`

func (l *looking) ownFlags(fl *flag.FlagSet, name string, most int) {
	about := map[string]string{"schema": "how many `elements` of each label to look at", "show": "most `neighbors` to read", "check": "most `ids` to print of each kind"}[name]
	if about == "" {
		about = "most `results` to print"
	}
	fl.BoolVar(&l.json, "json", false, "answer as JSON")
	fl.IntVar(&l.most, "max", most, about)
	switch name {
	case "find":
		fl.StringVar(&l.keys, "keys", "", "print only these `properties`, as name,freight")
	case "query":
		fl.BoolVar(&l.write, "write", false, "let the traversal change the graph")
	case "changes":
		fl.StringVar(&l.save, "save", "", "note the graph as it is now in this `file`")
		fl.StringVar(&l.since, "since", "", "say what changed since this `file` was saved")
	}
}

func inspectGraph(name string, args []string, out io.Writer) error {
	l, cfg, err := parseLook(name, args)
	if err != nil {
		return err
	}
	l.db, l.out = gremlin.New(*cfg), out
	defer l.db.Close()
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	return whereToLook(lookCommands()[name].run(ctx, l), cfg)
}

// whereToLook adds how to say where the graph is, if it is not there.
func whereToLook(err error, cfg *gremlin.Config) error {
	switch {
	case errors.Is(err, gremlin.ErrUnavailable) && cfg.URL == "ws://localhost:8182/gremlin":
		return fmt.Errorf("%w\n! This is the default address. Give the address of your graph with -url or GRAPH_TRAVERSER_URL", err)
	case gremlin.WrongSource(err):
		return fmt.Errorf("%w\n! The server has no traversal source %q. Give the name with -source or GRAPH_TRAVERSER_SOURCE. The code that uses the graph has it too", err, cfg.TraversalSource)
	}
	return err
}

func (l *looking) asJSON(v any) error {
	enc := json.NewEncoder(l.out)
	enc.SetEscapeHTML(false)
	return enc.Encode(v)
}

func showSchema(ctx context.Context, l *looking) error {
	s, err := l.db.Schema(ctx, l.most)
	if err != nil {
		return err
	}
	if l.json {
		return l.asJSON(s)
	}
	inspect.Schema(l.out, s)
	return nil
}

func find(ctx context.Context, l *looking) error {
	q := inspect.Terms(l.args)
	if err := q.Validate(); err != nil {
		return err
	}
	found, err := l.db.Search(ctx, q, l.most)
	if err != nil {
		return err
	}
	if l.json {
		return l.asJSON(inspect.ElementsJSON(&found.Elements))
	}
	if len(found.Vertices)+len(found.Edges) == 0 {
		return l.noneFound(ctx, q)
	}
	inspect.Elements(l.out, found, splitList(l.keys))
	if len(found.Vertices) == l.most || len(found.Edges) == l.most {
		_, err = fmt.Fprintf(l.out, "There may be more: these are the first %d.\n", l.most)
	}
	return err
}

func (l *looking) noneFound(ctx context.Context, q graph.Query) error {
	_, _ = fmt.Fprintln(l.out, "Nothing matches.")
	hints := []string{}
	if hint := inspect.Quoted(l.args); hint != "" {
		hints = append(hints, hint)
	}
	if s, err := l.db.Schema(ctx, sampled); err == nil { // a hint is not worth failing for
		hints = append(hints, inspect.HintsFor(q, s)...)
	}
	for _, h := range hints {
		_, _ = fmt.Fprintln(l.out, "! "+h)
	}
	return nil
}

// possible lists the ids that a text may stand for. Graphs tell the number 1 from the text "1".
func possible(s string) []any {
	out := []any{}
	for _, t := range []string{"long", "int"} {
		if id, err := graph.ParseScalar(t, s); err == nil {
			out = append(out, id)
		}
	}
	if id, err := uuid.Parse(s); err == nil {
		out = append(out, id)
	}
	return append(out, s)
}

func show(ctx context.Context, l *looking) error {
	if len(l.args) != 1 {
		return errors.New("show takes the id of one vertex")
	}
	for _, id := range possible(l.args[0]) {
		got, err := l.db.Subgraph(ctx, []any{id}, id, l.most)
		if errors.Is(err, gremlin.ErrNotFound) || gremlin.WrongID(err) {
			continue
		}
		if err != nil {
			return err
		}
		i := slices.IndexFunc(got.Vertices, func(v *graph.Vertex) bool { return graph.Key(v.ID) == graph.Key(id) })
		if i < 0 {
			continue
		}
		if l.json {
			return l.asJSON(inspect.ElementsJSON(&got.Elements))
		}
		inspect.Vertex(l.out, got, id)
		return nil
	}
	return fmt.Errorf("no vertex has the id %s. \"graph-traverser find %s\" looks in all properties, and at edges", l.args[0], l.args[0])
}

func query(ctx context.Context, l *looking) error {
	text := strings.Join(l.args, " ")
	if text == "" {
		return errors.New(`query takes a traversal, such as "g.V().groupCount().by(label)"`)
	}
	got, err := l.traverse(ctx, text)
	if err != nil {
		return l.withHints(ctx, text, err)
	}
	hints := []string{}
	if nothing(got) && !l.write {
		hints = append(hints, l.hints(ctx, text)...)
	}
	results := make([]json.RawMessage, len(got.Items))
	for i, v := range got.Items {
		results[i] = inspect.Plain(v)
	}
	if l.json {
		return l.asJSON(map[string]any{"results": results, "total": got.Total, "hints": hints})
	}
	l.lines(got, results, hints)
	return nil
}

// hints says why a query may have given nothing. A hint is not worth failing for.
func (l *looking) hints(ctx context.Context, text string) []string {
	s, err := l.db.Schema(ctx, sampled)
	if err != nil {
		return nil
	}
	if out := inspect.Hints(text, s); len(out) > 0 {
		return out
	}
	var out []string
	for _, asked := range inspect.Asked(text) {
		look := asked
		look.Value = strings.TrimSpace(look.Value)
		found, err := l.db.Search(ctx, graph.Query{Terms: []graph.Term{look}}, l.most)
		if err != nil {
			continue
		}
		if near := inspect.Near(asked, found); near != "" {
			out = append(out, near)
		}
	}
	return out
}

func (l *looking) withHints(ctx context.Context, text string, err error) error {
	if errors.Is(err, gremlin.ErrUnavailable) || errors.Is(err, gremlin.ErrNotReading) {
		return err
	}
	s, _ := l.db.Schema(ctx, sampled) // there is an error to report already
	for _, h := range inspect.Failed(text, err, s) {
		err = fmt.Errorf("%w\n! %s", err, h)
	}
	return err
}

func (l *looking) lines(got *gremlin.ScriptResult, results []json.RawMessage, hints []string) {
	for _, r := range results {
		_, _ = fmt.Fprintf(l.out, "%s\n", r)
	}
	if got.Total == 0 {
		_, _ = fmt.Fprintln(l.out, map[bool]string{true: "Done. It gave no results, as drop() does.", false: "No results."}[l.write])
	}
	if got.Truncated {
		_, _ = fmt.Fprintf(l.out, "… and %d more of %d (-max shows more)\n", got.Total-len(got.Items), got.Total)
	}
	for _, s := range hints {
		_, _ = fmt.Fprintln(l.out, "! "+s)
	}
}

func (l *looking) traverse(ctx context.Context, text string) (*gremlin.ScriptResult, error) {
	if l.write {
		return l.db.Script(ctx, text, false, l.most)
	}
	return l.db.Read(ctx, text, l.most)
}

// nothing is whether a query gave no results, or only a count of 0.
func nothing(r *gremlin.ScriptResult) bool {
	return r.Total == 0 || r.Total == 1 && string(inspect.Plain(r.Items[0])) == "0"
}

const mostCompared = 100_000 // elements that changes reads, twice, into memory

// all reads the graph, if it is not too large to compare.
func (l *looking) all(ctx context.Context) (*graph.Elements, error) {
	s, err := l.db.Schema(ctx, 1)
	if err != nil {
		return nil, err
	}
	n := int64(0)
	for _, x := range slices.Concat(s.Vertices, s.Edges) {
		n += x.Count
	}
	if n > mostCompared {
		return nil, fmt.Errorf("this graph has %d elements, and check and changes read up to %d. Use a smaller test graph", n, mostCompared)
	}
	return l.db.All(ctx)
}

func changes(ctx context.Context, l *looking) error {
	if (len(l.command) > 0) == (l.save != "" || l.since != "") || len(l.args) > 0 {
		return errors.New("changes takes a command after --, or else -save file or -since file")
	}
	if len(l.command) == 0 {
		return l.compareFiles(ctx)
	}
	before, err := l.all(ctx)
	if err != nil {
		return err
	}
	cmd := exec.CommandContext(ctx, l.command[0], l.command[1:]...) //nolint:gosec // running it is what was asked for
	cmd.Stdin, cmd.Stdout, cmd.Stderr = os.Stdin, os.Stdout, os.Stderr
	if l.json {
		cmd.Stdout = os.Stderr // so that only the JSON is on stdout
	}
	failed := cmd.Run()
	var exit *exec.ExitError
	if failed != nil && !errors.As(failed, &exit) {
		return failed // it never ran
	}
	after, err := l.all(ctx)
	if err != nil {
		return err
	}
	return errors.Join(l.report(before, after), failed)
}

func (l *looking) compareFiles(ctx context.Context) error {
	now, err := l.all(ctx)
	if err != nil {
		return err
	}
	if l.since != "" {
		before, failed := readSaved(l.since)
		if failed != nil {
			return fmt.Errorf("%s: %w", l.since, failed)
		}
		err = l.report(before, now)
	}
	if err != nil || l.save == "" {
		return err
	}
	f, err := os.OpenFile(l.save, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o600) //nolint:gosec // the user names it, and only the user can read it
	if err != nil {
		return err
	}
	return errors.Join(inspect.Save(f, now), f.Close())
}

func readSaved(file string) (*graph.Elements, error) {
	f, err := os.Open(file) //nolint:gosec // the user names it
	if err != nil {
		return nil, err
	}
	defer f.Close()
	return inspect.Read(f)
}

func check(ctx context.Context, l *looking) error {
	g, err := l.all(ctx)
	if err != nil {
		return err
	}
	found := inspect.Check(g)
	if l.json {
		return l.asJSON(append([]inspect.Finding{}, found...))
	}
	inspect.Findings(l.out, found, l.most)
	return nil
}

func (l *looking) report(before, after *graph.Elements) error {
	d := inspect.Compare(before, after)
	if l.json {
		return l.asJSON(d)
	}
	_, _ = fmt.Fprintln(l.out, "\nWhat changed in the graph:")
	d.Text(l.out, l.most)
	return nil
}
