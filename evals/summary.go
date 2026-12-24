package main

import (
	"fmt"
	"slices"
	"strings"
)

// solved leaves out the link: without the program, nobody can know how to write one.
func (r *result) solved() bool {
	return r.Effort.Invalid == "" && !slices.ContainsFunc(r.Checks, func(c check) bool { return !c.OK && c.Name != "link" })
}

func (r *result) line() string {
	var wrong []string
	for _, c := range r.Checks {
		if !c.OK {
			wrong = append(wrong, c.Name)
		}
	}
	said := "solved"
	if len(wrong) > 0 {
		said = map[bool]string{true: "solved, but ", false: ""}[r.solved()] + "wrong: " + strings.Join(wrong, ", ")
	}
	if r.Effort.Invalid != "" {
		said = "INVALID: " + r.Effort.Invalid
	}
	return fmt.Sprintf("%-18s %-6s %3d calls %5dk tokens %4.0f s $%.2f  %s", r.Case, r.Arm, r.Effort.Tools, r.Effort.Tokens/1000, r.Effort.Seconds, r.Effort.Dollars, said)
}

// report is a text of tables with a column for each arm.
type report struct {
	byArm map[string][]result
	arms  []string // that have results
	lines []string
}

func (t *report) table(title string) {
	t.lines = append(t.lines, "", "## "+title, "", "| | "+strings.Join(t.arms, " | ")+" |", "|---|"+strings.Repeat("---|", len(t.arms)))
}

func (t *report) row(name string, cell func([]result) string) {
	cells := []string{name}
	for _, a := range t.arms {
		cells = append(cells, cell(t.byArm[a]))
	}
	t.lines = append(t.lines, "| "+strings.Join(cells, " | ")+" |")
}

// summary compares the arms, in Markdown: what was solved, which checks and which lessons
// went well, and what it took. Runs that are invalid count for nothing.
func summary(all []result) string {
	t := &report{byArm: map[string][]result{}}
	valid := 0
	for _, r := range all {
		if r.Effort.Invalid == "" {
			t.byArm[r.Arm] = append(t.byArm[r.Arm], r)
			valid++
		}
	}
	t.arms = slices.DeleteFunc(slices.Clone(arms), func(a string) bool { return t.byArm[a] == nil })
	t.lines = []string{fmt.Sprintf("# %d runs, %d invalid", len(all), len(all)-valid)}
	if slices.ContainsFunc(all, func(r result) bool { return !hard(r.Case) }) {
		t.easy()
	}
	if slices.ContainsFunc(all, func(r result) bool { return hard(r.Case) }) {
		t.hard(all)
	}
	t.table("Effort, the median of a run")
	for _, m := range measures {
		t.row(m.name, func(l []result) string { return fmt.Sprintf(m.format, median(l, m.of)) })
	}
	t.table("Runs in which the agent")
	for _, h := range habits {
		t.row(h.name, func(l []result) string {
			return share(len(slices.DeleteFunc(slices.Clone(l), func(r result) bool { return !h.of(r.Effort) })), len(l))
		})
	}
	return strings.Join(t.lines, "\n") + "\n"
}

func (t *report) easy() {
	t.table("Easy cases solved, with every check but the link right")
	t.row("**all**", func(l []result) string { return part(l, func(r result) bool { return !hard(r.Case) }) })
	for _, c := range easyCases {
		t.row(c.name, func(l []result) string { return part(l, func(r result) bool { return r.Case == c.name }) })
	}
	t.table("By lesson: the easy cases that need it, solved")
	for _, x := range lessons {
		t.row(x.name, func(l []result) string {
			if x.check != "" {
				return checksRight(l, x.check)
			}
			return part(l, func(r result) bool { return teaches(r.Case, x.name) })
		})
	}
	t.table("By check")
	for _, name := range []string{"cause", "elements", "link", "graph", "program untouched", "works"} {
		t.row(name, func(l []result) string { return checksRight(l, name) })
	}
}

// hard shows the share of parts that are right, in each run too, so that one can see how much
// the runs of one arm differ.
func (t *report) hard(all []result) {
	t.table("Hard cases: parts right")
	t.row("**all**", func(l []result) string { return percent(l, "") })
	for _, c := range hardCases {
		t.row(c.name, func(l []result) string { return percent(l, c.name) })
	}
	t.table("Hard cases: parts right in each run")
	for _, c := range hardCases {
		t.row(c.name, func(l []result) string { return eachRun(l, c.name) })
	}
	for _, c := range hardCases {
		of := slices.DeleteFunc(slices.Clone(all), func(r result) bool { return r.Case != c.name })
		if len(of) == 0 {
			continue
		}
		t.table("Part by part: " + c.name)
		for _, x := range of[0].Checks {
			t.row(strings.TrimPrefix(x.Name, "part: "), func(l []result) string {
				return checksRight(slices.DeleteFunc(slices.Clone(l), func(r result) bool { return r.Case != c.name }), x.Name)
			})
		}
	}
}

var measures = []struct {
	name, format string
	of           func(*effort) float64
}{
	{"tool calls", "%.0f", func(e *effort) float64 { return float64(e.Tools) }},
	{"failed calls", "%.0f", func(e *effort) float64 { return float64(e.Failed) }},
	{"thousands of tokens", "%.0f", func(e *effort) float64 { return float64(e.Tokens) / 1000 }},
	{"seconds", "%.0f", func(e *effort) float64 { return e.Seconds }},
	{"dollars", "%.2f", func(e *effort) float64 { return e.Dollars }},
}

var habits = []struct {
	name string
	of   func(*effort) bool
}{
	{"used the program", func(e *effort) bool { return len(e.Commands) > 0 }},
	{"looked into the graph with the program before its first edit", func(e *effort) bool { return e.Looked }},
	{"ran something under `changes`", func(e *effort) bool { return e.Commands["changes"] > 0 }},
}

func teaches(name, lesson string) bool {
	return slices.ContainsFunc(cases, func(c course) bool { return c.name == name && slices.Contains(c.teaches, lesson) })
}

func part(list []result, counts func(result) bool) string {
	n, solved := 0, 0
	for _, r := range list {
		if !counts(r) {
			continue
		}
		if n++; r.solved() {
			solved++
		}
	}
	return share(solved, n)
}

func checksRight(list []result, name string) string {
	n, right := 0, 0
	for _, r := range list {
		for _, c := range r.Checks {
			if kind, _, _ := strings.Cut(c.Name, ":"); kind != name && c.Name != name {
				continue
			}
			if n++; c.OK {
				right++
			}
		}
	}
	return share(right, n)
}

// parts counts what is right in a hard case, of all that is checked.
func (r *result) parts() (right, all int) {
	for _, c := range r.Checks {
		if all++; c.OK {
			right++
		}
	}
	return right, all
}

// percent is the share of parts that are right in the runs of a hard case, or of all.
func percent(list []result, name string) string {
	right, all := 0, 0
	for _, r := range list {
		if hard(r.Case) && (name == "" || r.Case == name) {
			some, n := r.parts()
			right, all = right+some, all+n
		}
	}
	if all == 0 {
		return "-"
	}
	return fmt.Sprintf("%.0f %% (%d of %d)", 100*float64(right)/float64(all), right, all)
}

func eachRun(list []result, name string) string {
	var out []string
	for _, r := range list {
		if r.Case == name {
			right, all := r.parts()
			out = append(out, fmt.Sprintf("%d/%d", right, all))
		}
	}
	return strings.Join(out, " ")
}

func hard(name string) bool {
	return slices.ContainsFunc(hardCases, func(c course) bool { return c.name == name })
}

func share(some, all int) string {
	if all == 0 {
		return "-"
	}
	return fmt.Sprintf("%d of %d", some, all)
}

func median(list []result, of func(*effort) float64) float64 {
	values := make([]float64, 0, len(list))
	for _, r := range list {
		values = append(values, of(r.Effort))
	}
	if len(values) == 0 {
		return 0
	}
	slices.Sort(values)
	return (values[(len(values)-1)/2] + values[len(values)/2]) / 2
}
