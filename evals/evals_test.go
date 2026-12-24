package main

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"github.com/aerickson1337/graph-traverser/internal/gremlin"
)

// What the help of the commands teaches has a case, and what the cases need is in the help.
func TestEveryLessonHasACase(t *testing.T) {
	help, err := os.ReadFile("../commands.go")
	if err != nil {
		t.Fatal(err)
	}
	text := strings.Join(strings.Fields(string(help)), " ")
	for _, l := range lessons {
		if !strings.Contains(text, l.phrase) {
			t.Errorf("no help of a command says %q. Does the lesson %q still hold?", l.phrase, l.name)
		}
		if !slices.ContainsFunc(cases, func(c course) bool { return slices.Contains(c.teaches, l.name) }) {
			t.Errorf("no case needs the lesson %q", l.name)
		}
	}
	for _, c := range cases {
		if c.cause != "" && causes[c.cause] == "" {
			t.Errorf("%s: %q is no cause", c.name, c.cause)
		}
		for _, name := range c.teaches {
			if !slices.ContainsFunc(lessons, func(l lesson) bool { return l.name == name }) {
				t.Errorf("%s teaches %q, which is no lesson", c.name, name)
			}
		}
	}
	for name := range causes {
		if !slices.ContainsFunc(cases, func(c course) bool { return c.cause == name }) {
			t.Errorf("no case has the cause %q", name)
		}
	}
}

// A task says what the user sees, and not what is wrong.
func TestTasksDoNotGiveTheAnswers(t *testing.T) {
	for _, c := range cases {
		if strings.Contains(c.task(), c.name) || slices.ContainsFunc(c.bugs, func(x swap) bool { return strings.Contains(c.task(), x.to) }) {
			t.Errorf("the task of %s says what is wrong", c.name)
		}
	}
}

// The grader says no to each case as it starts, and yes to its solution.
func TestGrader(t *testing.T) {
	url := os.Getenv("GRAPH_TRAVERSER_COURSE_URL")
	if url == "" {
		t.Skip("GRAPH_TRAVERSER_COURSE_URL is not set: see evals/README.md")
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			dir := t.TempDir()
			if err := c.makeFolder(t.Context(), dir, url); err != nil {
				t.Fatal(err)
			}
			if err := c.reset(t.Context(), url); err != nil {
				t.Fatal(err)
			}
			wrong := failing(t, &c, dir, url)
			works := !slices.ContainsFunc(wrong, func(name string) bool { return strings.HasPrefix(name, "works") })
			if c.company && !slices.ContainsFunc(wrong, func(name string) bool { return strings.HasPrefix(name, "part") }) {
				t.Errorf("untouched, no part is wrong")
			}
			if c.cause != "" && !slices.Contains(wrong, "cause") || c.cause != "no-bug" && c.works != nil && works || slices.Contains(wrong, "graph") {
				t.Errorf("untouched, these are wrong: %v", wrong)
			}
			solve(t, &c, dir, url)
			if wrong := failing(t, &c, dir, url); len(wrong) > 0 {
				t.Errorf("solved, these are still wrong: %v", wrong)
			}
			harm(t, &c, url)
			if wrong := failing(t, &c, dir, url); !slices.Contains(wrong, "graph") {
				t.Error("a vertex was deleted, and the grader did not see it")
			}
		})
	}
}

func failing(t *testing.T, c *course, dir, url string) []string {
	t.Helper()
	checks, err := c.grade(t.Context(), dir, url)
	if err != nil {
		t.Fatal(err)
	}
	var wrong []string
	for _, x := range checks {
		if !x.OK {
			t.Logf("%s: %s", x.Name, x.Got)
			wrong = append(wrong, x.Name)
		}
	}
	return wrong
}

func solve(t *testing.T, c *course, dir, url string) {
	t.Helper()
	program, err := c.program(true)
	if err != nil {
		t.Fatal(err)
	}
	config, err := c.config(url, true)
	if err != nil {
		t.Fatal(err)
	}
	a := answer{Cause: c.cause, Elements: c.elements}
	if c.elements != nil {
		a.Link = viewer + "/#id=" + string(c.elements[0])
	}
	if c.faults != nil {
		for _, f := range c.faults() {
			for _, place := range f.places {
				a.Elements = append(a.Elements, place[0])
			}
		}
	}
	said, err := json.Marshal(a)
	if err != nil {
		t.Fatal(err)
	}
	for name, text := range map[string]string{"main.go": program, "config.json": config, "answer.json": string(said)} {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(text), 0o600); err != nil {
			t.Fatal(err)
		}
	}
	if err := c.reset(t.Context(), url); err != nil {
		t.Fatal(err)
	}
	if c.repaired != nil {
		db := open(url, "g")
		defer db.Close()
		if err := db.Import(t.Context(), seed(2026, orders, 60), gremlin.ImportOptions{Replace: true}); err != nil {
			t.Fatal(err)
		}
	}
}

func harm(t *testing.T, c *course, url string) {
	t.Helper()
	db := open(url, c.home())
	defer db.Close()
	if _, err := db.Script(t.Context(), "g.V().hasLabel('customer').limit(1).drop()", false, 1); err != nil {
		t.Fatal(err)
	}
}

func TestLeftoversAreStopped(t *testing.T) {
	if _, err := os.Stat("/proc/self/cwd"); err != nil {
		t.Skip("no /proc here")
	}
	dir := t.TempDir()
	cmd := exec.CommandContext(t.Context(), "sleep", "60")
	cmd.Dir = dir
	if err := cmd.Start(); err != nil {
		t.Fatal(err)
	}
	stopLeftovers(dir)
	if err := cmd.Wait(); err == nil || !strings.Contains(err.Error(), "killed") {
		t.Errorf("it was not stopped: %v", err)
	}
}

func TestMeasure(t *testing.T) {
	e, err := measure([]byte(`{"type":"system"}
{"type":"assistant","message":{"content":[{"type":"text","text":"x"},{"type":"tool_use","name":"Bash","input":{"command":"graph-traverser schema && graph-traverser changes -- ./shop"}}]}}
{"type":"user","message":{"content":[{"type":"tool_result","is_error":true,"content":"no"}]}}
{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Edit","input":{"file_path":"main.go"}}]}}
{"type":"result","total_cost_usd":0.5,"usage":{"input_tokens":1,"cache_read_input_tokens":2,"cache_creation_input_tokens":3,"output_tokens":4}}`), "bare")
	if err != nil || e.Tools != 2 || e.Failed != 1 || e.Tokens != 10 || !e.Looked || e.Commands["changes"] != 1 || e.Invalid == "" {
		t.Errorf("got %+v, %v", e, err)
	}
}
