package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"github.com/aerickson1337/graph-traverser/internal/graph"
	"github.com/aerickson1337/graph-traverser/internal/inspect"
)

// check is one thing that is right or wrong, whoever looks at it.
type check struct {
	Name string `json:"name"`
	OK   bool   `json:"ok"`
	Got  string `json:"got,omitempty"` // what was there instead
}

type answer struct {
	Cause    string `json:"cause"`
	Elements []id   `json:"elements"`
	Link     string `json:"link"`
	Why      string `json:"why"`
}

// id is one of an element, written as a text or as a number.
type id string

func (i *id) UnmarshalJSON(b []byte) error {
	var n json.Number // which takes both
	err := json.Unmarshal(b, &n)
	*i = id(n)
	return err
}

// grade looks at the answer, at the graph as it was left, and at what the program does now.
func (c *course) grade(ctx context.Context, dir, url string) ([]check, error) {
	out := c.said(dir)
	left, err := c.left(ctx, url)
	if err != nil {
		return nil, err
	}
	out = append(out, is("graph", left == "", left))
	if c.bugs == nil && c.adds == nil && c.source == "" {
		now, err := os.ReadFile(filepath.Join(dir, "main.go"))
		was, _ := c.program(false)
		out = append(out, is("program untouched", err == nil && string(now) == was, "main.go was changed"))
	}
	return append(out, c.behavior(ctx, dir, url)...), nil
}

// said grades the answer.
func (c *course) said(dir string) []check {
	var a answer
	b, err := os.ReadFile(filepath.Join(dir, "answer.json"))
	if err == nil {
		err = json.Unmarshal(b, &a)
	}
	if err != nil {
		a.Cause = "no answer: " + err.Error()
	}
	var out []check
	if c.cause != "" {
		out = append(out, is("cause", a.Cause == c.cause, a.Cause))
	}
	if c.faults != nil {
		out = append(out, found(c.faults(), a.Elements)...)
	}
	if c.elements != nil {
		slices.Sort(a.Elements)
		out = append(out, is("elements", slices.Equal(a.Elements, c.elements), fmt.Sprint(a.Elements)),
			is("link", strings.HasPrefix(a.Link, viewer) && strings.HasSuffix(a.Link, "#id="+string(c.elements[0])), a.Link))
	}
	return out
}

func is(name string, ok bool, got string) check {
	if ok {
		got = ""
	}
	return check{name, ok, got}
}

// left says what is different in the graph and should not be.
func (c *course) left(ctx context.Context, url string) (string, error) {
	db := open(url, c.home())
	defer db.Close()
	now, err := db.All(ctx)
	if err != nil {
		return "", err
	}
	d := inspect.Compare(c.planted(), now)
	d.Notes = nil
	d.Changes = slices.DeleteFunc(d.Changes, func(x inspect.Change) bool {
		return x.What == "changed" && slices.Contains(c.repaired, id(graph.Encode(x.ID).V.(string))) //nolint:forcetypeassert,errcheck // the ids are numbers, which are text there
	})
	if len(d.Changes) == 0 {
		return "", nil
	}
	var b strings.Builder
	d.Text(&b, 5)
	return b.String(), nil
}

// behavior builds the program and runs the commands of the case, each of which is a check.
func (c *course) behavior(ctx context.Context, dir, url string) []check {
	ctx, stop := context.WithTimeout(ctx, 3*time.Minute)
	defer stop()
	program := filepath.Join(dir, "graded")
	if c.works == nil && c.parts == nil {
		return nil
	}
	_, failed := output(ctx, dir, "go", "build", "-o", program, ".")
	if failed == nil && (c.bugs != nil || c.adds != nil) { // else it has to work on the graph as it was left
		failed = c.reset(ctx, url)
	}
	if c.parts != nil {
		return c.parts(&bench{ctx, dir, program, url, c, failed})
	}
	out := make([]check, 0, len(c.works))
	before := ""
	for _, w := range c.works {
		err := failed
		if err == nil {
			before, err = w.try(ctx, dir, program, url, before)
		}
		out = append(out, is("works: "+w.args[0], err == nil, fmt.Sprint(err)))
	}
	return out
}

// try runs the command, and returns the first line that it printed.
func (w want) try(ctx context.Context, dir, program, url, before string) (string, error) {
	got, err := output(ctx, dir, program, w.args...)
	if err != nil {
		return "", err
	}
	first := strings.Join(got[:min(1, len(got))], "")
	return first, errors.Join(w.met(got, before), w.inGraph(ctx, url, first))
}

func (w want) met(got []string, before string) error {
	if w.lines != nil && !slices.Equal(got, w.lines) {
		return fmt.Errorf("printed %q, not %q", got, w.lines)
	}
	if has := strings.ReplaceAll(w.has, "$1", before); w.has != "" && !slices.Contains(got, has) {
		return fmt.Errorf("printed no line %q", has)
	}
	return nil
}

func (w want) inGraph(ctx context.Context, url, printed string) error {
	if w.left == nil && w.wrote == nil {
		return nil
	}
	db := open(url, "g")
	defer db.Close()
	now, err := db.All(ctx)
	if err != nil {
		return err
	}
	n := map[string]int64{}
	for _, v := range now.Vertices {
		n[v.Label]++
	}
	for label, want := range w.left {
		if n[label] != want {
			return fmt.Errorf("the graph has %d of %s, not %d", n[label], label, want)
		}
	}
	if w.wrote == nil {
		return nil
	}
	return w.wrote(now, printed)
}

func output(ctx context.Context, dir, name string, args ...string) ([]string, error) {
	cmd := exec.CommandContext(ctx, name, args...)
	cmd.Dir = dir
	b, err := cmd.Output()
	if exit := new(exec.ExitError); errors.As(err, &exit) {
		return nil, fmt.Errorf("%s: %w: %.300s", filepath.Base(name), err, exit.Stderr)
	}
	return strings.Split(strings.TrimSuffix(string(b), "\n"), "\n")[:strings.Count(string(b), "\n")], err
}
