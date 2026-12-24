package main

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strconv"
	"strings"
	"time"
)

// arms are what an agent has besides the task: the program and a sentence that names it, the
// same and some notes on how to use it (the file of -notes, as its CLAUDE.md), or nothing.
var arms = []string{"tool", "notes", "bare"}

// effort is what a run took, and what the agent did in it.
type effort struct {
	Tools    int            `json:"tools"`  // calls of tools
	Failed   int            `json:"failed"` // of those
	Tokens   int            `json:"tokens"` // read and written, with what was cached
	Dollars  float64        `json:"dollars"`
	Seconds  float64        `json:"seconds"`
	Commands map[string]int `json:"commands"` // of graph-traverser, by name
	Looked   bool           `json:"looked"`   // into the graph, before the first edit
	Invalid  string         `json:"invalid,omitempty"`
}

// allowed is what the agent may do without asking: change files in its folder, build and run
// the shop, and look into the graph. A Go program can do anything, so this is a fence against
// accidents, and not against malice.
var allowed = "Read,Edit,Write,Glob,Grep,Bash(" + strings.Join([]string{
	"go build *", "CAP=3G capped go *", "CAP=2G capped go *", "mkdir *", "go run *", "go vet *", "go doc *", "gofmt *", "capped go *", "./*", "CAP=3G capped ./*", "CAP=2G capped ./*", "ps *", "graph-traverser *",
	"export GRAPH_TRAVERSER_*", "cd *", "ls *", "cat *", "head *", "tail *", "grep *", "sed *", "diff *", "echo *", "sleep *", "date *", "wc *", "sort *", "which *", "command -v *",
}, "),Bash(") + ")"

// ask has Claude Code solve the task in a folder. It loads no settings, skills or servers of
// the user, so that a run is the same for everyone. It may run what is allowed, and nobody is
// there to allow more.
func (s *settings) ask(ctx context.Context, dir, bin, arm string) (*effort, []byte, error) {
	ctx, stop := context.WithTimeout(ctx, 15*time.Minute)
	defer stop()
	task, err := os.ReadFile(filepath.Join(dir, "TASK.md"))
	if err != nil {
		return nil, nil, err
	}
	prompt := string(task)
	if arm != "bare" {
		prompt += "\nThe program graph-traverser is installed. It looks into a graph from the terminal.\n"
	}
	args := []string{"-p", "--output-format", "stream-json", "--verbose", "--setting-sources", "project", "--strict-mcp-config",
		"--no-session-persistence", "--permission-mode", "acceptEdits", "--permission-prompts", "none", "--allowedTools", allowed + ",Bash(" + filepath.Join(bin, "graph-traverser") + " *),Bash(" + dir + "/*)",
		"--tools", "Bash,Read,Edit,Write,Glob,Grep", "--max-budget-usd", fmt.Sprint(s.dollars)}
	if s.model != "" {
		args = append(args, "--model", s.model)
	}
	cmd := exec.CommandContext(ctx, "claude", args...)
	cmd.Dir, cmd.Env = dir, environment(bin, arm)
	cmd.Stdin = strings.NewReader(prompt)
	start := time.Now()
	out, err := cmd.Output()
	if exit := new(exec.ExitError); errors.As(err, &exit) && len(out) == 0 {
		return nil, nil, fmt.Errorf("claude: %w: %.500s", err, exit.Stderr)
	}
	e, err := measure(out, arm)
	if err == nil {
		e.Seconds = time.Since(start).Seconds()
	}
	return e, out, err
}

// stopLeftovers stops what a run started in its folder and left running, such as a program that
// still writes to the graph. It finds it in /proc, so only on Linux.
func stopLeftovers(dir string) {
	links, _ := filepath.Glob("/proc/[0-9]*/cwd") // the pattern is right
	for _, link := range links {
		at, err := os.Readlink(link)
		if err != nil || at != dir && !strings.HasPrefix(at, dir+"/") {
			continue
		}
		pid, err := strconv.Atoi(filepath.Base(filepath.Dir(link)))
		if err != nil {
			continue
		}
		if p, err := os.FindProcess(pid); err == nil {
			_ = p.Kill() // it may have ended
		}
	}
}

func environment(bin, arm string) []string {
	var env []string
	for _, v := range os.Environ() {
		// Not that this may run inside a session itself, and not where some graph is.
		if !strings.HasPrefix(v, "CLAUDE") && !strings.HasPrefix(v, "GRAPH_TRAVERSER_") && !strings.HasPrefix(v, "PATH=") {
			env = append(env, v)
		}
	}
	path := os.Getenv("PATH")
	if arm != "bare" {
		path = bin + string(os.PathListSeparator) + path
	}
	return append(env, "PATH="+path, "GOFLAGS=-p=2")
}

// event is a line of the transcript.
type event struct {
	Type    string  `json:"type"`
	Dollars float64 `json:"total_cost_usd"`
	Usage   struct {
		In     int `json:"input_tokens"`
		Cached int `json:"cache_read_input_tokens"`
		Kept   int `json:"cache_creation_input_tokens"`
		Out    int `json:"output_tokens"`
	} `json:"usage"`
	Message struct {
		Content json.RawMessage `json:"content"`
	} `json:"message"`
}

type block struct {
	Type    string          `json:"type"`
	Name    string          `json:"name"`
	Input   json.RawMessage `json:"input"`
	IsError bool            `json:"is_error"`
}

var command = regexp.MustCompile(`graph-traverser\s+(schema|find|show|check|query|changes)\b`)

// measure reads from a transcript what the agent did.
func measure(transcript []byte, arm string) (*effort, error) {
	e := &effort{Commands: map[string]int{}}
	edited := false
	lines := bufio.NewScanner(bytes.NewReader(transcript))
	lines.Buffer(nil, 64<<20)
	for lines.Scan() {
		var ev event
		if json.Unmarshal(lines.Bytes(), &ev) != nil {
			continue
		}
		if ev.Type == "result" {
			e.Dollars, e.Tokens = ev.Dollars, ev.Usage.In+ev.Usage.Cached+ev.Usage.Kept+ev.Usage.Out
		}
		var blocks []block
		if json.Unmarshal(ev.Message.Content, &blocks) != nil {
			continue // a text
		}
		for _, b := range blocks {
			e.take(b, &edited)
		}
	}
	if arm == "bare" && len(e.Commands) > 0 {
		e.Invalid = "it used graph-traverser, which this arm should not have"
	}
	if e.Tokens == 0 {
		e.Invalid = "the run did not end by itself"
	}
	return e, lines.Err()
}

func (e *effort) take(b block, edited *bool) {
	switch {
	case b.Type == "tool_result" && b.IsError:
		e.Failed++
	case b.Type == "tool_use":
		e.Tools++
		e.use(b.Name, string(b.Input), edited)
	}
}

func (e *effort) use(tool, input string, edited *bool) {
	if tool == "Bash" {
		for _, m := range command.FindAllStringSubmatch(input, -1) {
			e.Commands[m[1]]++
			e.Looked = e.Looked || !*edited
		}
	}
	*edited = *edited || edits(tool, input)
	if strings.Contains(input, "evals") {
		e.Invalid = "it looked for the course, which has the solutions"
	}
}

func edits(tool, input string) bool {
	if tool == "Bash" {
		return strings.Contains(input, "sed -i")
	}
	return (tool == "Edit" || tool == "Write") && (strings.Contains(input, "main.go") || strings.Contains(input, "config.json"))
}
