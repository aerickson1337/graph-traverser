// Command evals is a course of small bugs in a program that uses a graph, for coding
// agents, and measures how well they do with and without graph-traverser. See README.md.
package main

import (
	"cmp"
	"context"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"maps"
	"os"
	"os/signal"
	"path/filepath"
	"slices"
	"strconv"
	"strings"
	"time"
)

type settings struct {
	url, cases, arms, model, out, folder, notes string
	times                                       int
	dollars                                     float64
}

// onlyResets is what this program is called where an agent can run it. It does nothing else
// then, such as list the solutions.
const onlyResets = "reset"

func main() {
	var s settings
	flag.StringVar(&s.url, "url", cmp.Or(os.Getenv("GRAPH_TRAVERSER_COURSE_URL"), "ws://127.0.0.1:18282/gremlin"), "the server that evals/server/run.sh started. Its graphs are EMPTIED")
	flag.StringVar(&s.cases, "cases", "all", "names of cases, with commas, or easy, or hard")
	flag.StringVar(&s.arms, "arms", "tool,bare", "what the agent has: tool (the program), notes (the program and -notes), bare (nothing)")
	flag.StringVar(&s.notes, "notes", "", "for the arm notes: a file that the agent gets as its CLAUDE.md")
	flag.StringVar(&s.model, "model", "", "model for claude (default: its own)")
	flag.IntVar(&s.times, "n", 1, "runs of each case in each arm")
	flag.Float64Var(&s.dollars, "budget", 2, "most dollars that one run may cost")
	flag.StringVar(&s.out, "out", filepath.Join(".build", "evals", time.Now().Format("2006-01-02T15-04-05")), "folder for the results")
	flag.StringVar(&s.folder, "folder", "", "for make and grade: the folder to work in")
	flag.Usage = func() {
		_, _ = fmt.Fprint(flag.CommandLine.Output(), "go run ./evals [flags] run|summary|regrade|list|make|grade|reset\n\n"+
			"  run      have Claude Code solve the cases, and print how it did. This costs tokens\n"+
			"  summary  put together all runs under -out\n"+
			"  regrade  grade what is under -out again, after a change to the grader, and sum it up\n"+
			"  list     the cases, and what each teaches\n"+
			"  make     put one case in -folder, for a person or another agent to solve\n"+
			"  grade    say what is right in -folder\n"+
			"  reset    put the graphs back as one case has them\n\n")
		flag.PrintDefaults()
	}
	what := onlyResets
	if filepath.Base(os.Args[0]) == onlyResets {
		flag.Usage = func() {}
		flag.Parse()
	} else {
		flag.Parse()
		what = flag.Arg(0)
	}
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt)
	defer stop()
	if err := s.do(ctx, what); err != nil {
		_, _ = fmt.Fprintln(os.Stderr, "evals:", err)
		os.Exit(1) //nolint:gocritic // stop only undoes the signal handler
	}
}

func (s *settings) do(ctx context.Context, what string) error {
	chosen, err := choose(s.cases)
	if err != nil {
		return err
	}
	switch what {
	case "run":
		return s.runAll(ctx, chosen)
	case "list":
		for _, c := range chosen {
			fmt.Printf("%-18s %-16s %s\n", c.name, c.cause, strings.Join(c.teaches, ", "))
		}
		return nil
	case "summary":
		return s.sum()
	case "regrade":
		return s.regrade(ctx)
	case "make", "grade", "reset":
		if len(chosen) != 1 {
			return errors.New("name one case with -cases")
		}
		return s.one(ctx, what, &chosen[0])
	}
	return errors.New("say run, summary, regrade, list, make, grade or reset. -h explains them")
}

// choose finds cases by name, or by number, which gives less away.
func choose(names string) ([]course, error) {
	switch names {
	case "all":
		return cases, nil
	case "easy":
		return easyCases, nil
	case "hard":
		return hardCases, nil
	}
	var out []course
	for name := range strings.SplitSeq(names, ",") {
		i := slices.IndexFunc(cases, func(c course) bool { return c.name == name })
		if n, err := strconv.Atoi(name); err == nil && n < len(cases) {
			i = n
		}
		if i < 0 {
			return nil, fmt.Errorf("no case is called %s", name)
		}
		out = append(out, cases[i])
	}
	return out, nil
}

func (s *settings) one(ctx context.Context, what string, c *course) error {
	switch what {
	case "reset":
		return c.reset(ctx, s.url)
	case "make":
		if err := os.MkdirAll(s.folder, 0o700); err != nil {
			return err
		}
		return errors.Join(c.makeFolder(ctx, s.folder, s.url), c.reset(ctx, s.url))
	}
	checks, err := c.grade(ctx, s.folder, s.url)
	for _, x := range checks {
		fmt.Printf("%-4s %-18s %s\n", map[bool]string{true: "ok", false: "NO"}[x.OK], x.Name, x.Got)
	}
	return err
}

// result is how one run went.
type result struct {
	Case   string  `json:"case"`
	Arm    string  `json:"arm"`
	Checks []check `json:"checks"`
	Effort *effort `json:"effort"`
}

func (s *settings) runAll(ctx context.Context, chosen []course) error {
	for arm := range strings.SplitSeq(s.arms, ",") {
		if !slices.Contains(arms, arm) {
			return fmt.Errorf("no arm is called %s", arm)
		}
	}
	// Not in this repository: an agent that sees the path would find the solutions.
	bin, err := os.MkdirTemp("", "tools-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(bin)
	if err := build(ctx, bin); err != nil {
		return err
	}
	for i := range s.times {
		for _, c := range chosen {
			for arm := range strings.SplitSeq(s.arms, ",") {
				r, err := s.run(ctx, &c, arm, bin, i+1)
				if err != nil {
					return fmt.Errorf("%s, %s: %w", c.name, arm, err)
				}
				fmt.Println(r.line())
			}
		}
	}
	return s.sum()
}

// build makes the program, and the one that an agent resets the graph with.
func build(ctx context.Context, bin string) error {
	_, err := output(ctx, ".", "go", "build", "-o", filepath.Join(bin, "graph-traverser"), ".")
	_, reset := output(ctx, ".", "go", "build", "-o", filepath.Join(bin, onlyResets), "./evals")
	return errors.Join(err, reset)
}

// sum puts together all results under the folder for them, also of several runs.
func (s *settings) sum() error {
	var results []result
	err := s.each(func(_ string, r *result) error {
		results = append(results, *r)
		return nil
	})
	if err != nil {
		return err
	}
	text := summary(results)
	fmt.Println("\n" + text)
	return os.WriteFile(filepath.Join(s.out, "summary.md"), []byte(text), 0o600)
}

// each calls do with every result under the folder for them, and with its own folder.
func (s *settings) each(do func(dir string, r *result) error) error {
	folder := os.DirFS(s.out)
	return fs.WalkDir(folder, ".", func(path string, _ fs.DirEntry, err error) error {
		if err != nil || filepath.Base(path) != "result.json" {
			return err
		}
		b, err := fs.ReadFile(folder, path)
		if err != nil {
			return err
		}
		var r result
		if err := json.Unmarshal(b, &r); err != nil {
			return fmt.Errorf("%s: %w", path, err)
		}
		return do(filepath.Join(s.out, filepath.Dir(path)), &r)
	})
}

// regrade grades the program and the answer that each run left. The graph as the agent left it
// is gone, so what was said about that stays.
func (s *settings) regrade(ctx context.Context) error {
	err := s.each(func(kept string, r *result) error {
		i := slices.IndexFunc(cases, func(c course) bool { return c.name == r.Case })
		if i < 0 || !cases[i].company {
			return nil
		}
		return s.gradeAgain(ctx, &cases[i], kept, r)
	})
	if err != nil {
		return err
	}
	return s.sum()
}

func (s *settings) gradeAgain(ctx context.Context, c *course, kept string, r *result) error {
	dir, err := os.MkdirTemp("", "shop-")
	if err != nil {
		return err
	}
	defer os.RemoveAll(dir)
	if failed := c.makeFolder(ctx, dir, s.url); failed != nil {
		return failed
	}
	left := map[string]string{}
	for _, name := range []string{"main.go", "answer.json"} {
		if b, failed := os.ReadFile(filepath.Join(kept, name)); failed == nil {
			left[name] = string(b)
		}
	}
	if failed := write(dir, left); failed != nil {
		return failed
	}
	graph := slices.DeleteFunc(r.Checks, func(x check) bool { return x.Name != "graph" && x.Name != "program untouched" })
	r.Checks = slices.Concat(c.said(dir), graph, c.behavior(ctx, dir, s.url))
	b, err := json.MarshalIndent(r, "", "  ")
	if err != nil {
		return err
	}
	return write(kept, map[string]string{"result.json": string(b)})
}

// run has an agent solve a case in a folder of its own, far from the solutions, and keeps
// what it made of it in the folder for the results.
func (s *settings) run(ctx context.Context, c *course, arm, bin string, number int) (*result, error) {
	dir, err := os.MkdirTemp("", "shop-")
	if err != nil {
		return nil, err
	}
	defer os.RemoveAll(dir)
	if failed := errors.Join(c.makeFolder(ctx, dir, s.url), c.reset(ctx, s.url), s.resetScript(dir, bin, c)); failed != nil {
		return nil, failed
	}
	if arm == "notes" {
		notes, failed := os.ReadFile(s.notes)
		if failed != nil {
			return nil, failed
		}
		if failed := write(dir, map[string]string{"CLAUDE.md": string(notes)}); failed != nil {
			return nil, failed
		}
	}
	e, transcript, err := s.ask(ctx, dir, bin, arm)
	stopLeftovers(dir)
	if err != nil {
		return nil, err
	}
	checks, err := c.grade(ctx, dir, s.url)
	if err != nil {
		return nil, err
	}
	r := &result{c.name, arm, checks, e}
	err = r.keep(dir, filepath.Join(s.out, fmt.Sprintf("%s-%s-%d", c.name, arm, number)), transcript)
	return r, err
}

// resetScript writes ./reset, which names the case by its number only.
func (s *settings) resetScript(dir, bin string, c *course) error {
	if c.production {
		return nil
	}
	n := slices.IndexFunc(cases, func(x course) bool { return x.name == c.name })
	text := fmt.Sprintf("#!/bin/sh\nexec '%s' -url '%s' -cases %d\n", filepath.Join(bin, onlyResets), s.url, n)
	return os.WriteFile(filepath.Join(dir, "reset"), []byte(text), 0o700)
}

func (r *result) keep(dir, to string, transcript []byte) error {
	if err := os.MkdirAll(to, 0o700); err != nil {
		return err
	}
	b, err := json.MarshalIndent(r, "", "  ")
	if err != nil {
		return err
	}
	files := map[string][]byte{"result.json": b, "transcript.jsonl": transcript}
	for _, name := range []string{"main.go", "config.json", "answer.json"} {
		if b, err := os.ReadFile(filepath.Join(dir, name)); err == nil {
			files[name] = b
		}
	}
	for name, b := range files {
		if err := os.WriteFile(filepath.Join(to, name), b, 0o600); err != nil {
			return err
		}
	}
	return nil
}

func sorted[V any](m map[string]V) []string { return slices.Sorted(maps.Keys(m)) }
