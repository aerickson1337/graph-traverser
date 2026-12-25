package main

import (
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func TestParse(t *testing.T) {
	for _, c := range []struct {
		name, title, body string
		want              commit
	}{
		{"a type", "fix: Back works", "", commit{kind: "fix", subject: "Back works"}},
		{"a scope", "feat(canvas): links", "", commit{kind: "feat", scope: "canvas", subject: "links"}},
		{"no type", "Back works", "", commit{subject: "Back works"}},
		{"an unknown type", "viewer: faster", "", commit{subject: "viewer: faster"}},
		{"no space", "fix:it", "", commit{subject: "fix:it"}},
		{"breaking by its mark", "feat!: links", "", commit{kind: "feat", subject: "links", breaking: []string{"links"}}},
		{"a footer says more than the mark", "feat(ui)!: links", "BREAKING CHANGE: old links", commit{kind: "feat", scope: "ui", subject: "links", breaking: []string{"old links"}}},
		{"a list, and prose that is not in it", "fix: x", "Why it was so.\n\n- one\n  goes on\n- two\nnot this\n  nor this", commit{kind: "fix", subject: "x", details: []string{"one goes on", "two"}}},
		{"footers over lines", "fix: x", "- one\n\nBREAKING-CHANGE: a\nb\n  c\nUpgrade: d\nCo-authored-by: Z <z@example.com>\nUpgrade: e\n\nnot this",
			commit{kind: "fix", subject: "x", details: []string{"one"}, breaking: []string{"a b c"}, upgrade: []string{"d", "e"}}},
		{"a sentence that wraps before the name of a footer", "fix: x", "They come from BREAKING CHANGE: and\nUpgrade: footers, and\nBREAKING CHANGE: too.\n\nUpgrade: d",
			commit{kind: "fix", subject: "x", upgrade: []string{"d"}}},
		{"a footer right after a list", "fix: x", "- one\nUpgrade: d", commit{kind: "fix", subject: "x", details: []string{"one"}, upgrade: []string{"d"}}},
		{"an empty footer", "fix: x", "Upgrade:  \nRefs #12", commit{kind: "fix", subject: "x"}},
		{"text on the line after a footer", "fix: x", "Upgrade:\n  d", commit{kind: "fix", subject: "x", upgrade: []string{"d"}}},
		{"Windows lines", "fix: x", "- one\r\n\r\nUpgrade: d\r\n", commit{kind: "fix", subject: "x", details: []string{"one"}, upgrade: []string{"d"}}},
	} {
		t.Run(c.name, func(t *testing.T) {
			got := parse("", c.title, c.body)
			for _, list := range []*[]string{&got.details, &got.breaking, &got.upgrade} {
				if len(*list) == 0 {
					*list = nil
				}
			}
			if !reflect.DeepEqual(got, c.want) {
				t.Errorf("\n got %+v\nwant %+v", got, c.want)
			}
		})
	}
}

func TestProblems(t *testing.T) {
	const title, upgrade = "not a Conventional Commit", "what to know before an upgrade"
	for _, c := range []struct {
		name     string
		messages []string
		want     []string
	}{
		{"none", nil, nil},
		{"nobody notices", []string{"docs: x", "ci: y"}, nil},
		{"a fix that says nothing about it", []string{"fix: x"}, []string{upgrade}},
		{"nothing to know", []string{"fix: x\nUpgrade: nothing"}, nil},
		{"one commit says it for all", []string{"feat: x", "test: y\nUpgrade: z"}, nil},
		{"the mark is enough", []string{"feat!: x"}, nil},
		{"both", []string{"X", "perf: y"}, []string{title, upgrade}},
	} {
		t.Run(c.name, func(t *testing.T) {
			got := problems(commits(c.messages...))
			if len(got) != len(c.want) {
				t.Fatalf("%d problems: %q", len(got), got)
			}
			for i, part := range c.want {
				if !strings.Contains(got[i], part) {
					t.Errorf("%q does not say %q", got[i], part)
				}
			}
		})
	}
}

func commits(messages ...string) []commit {
	var out []commit
	for _, m := range messages {
		title, body, _ := strings.Cut(m, "\n")
		out = append(out, parse("abc1234", title, body))
	}
	return out
}

func TestNotes(t *testing.T) {
	got := notes(commits(
		"fix(server): no null for edges\nUpgrade: nothing",
		"feat(canvas): share what is on it\n- Press l.\n\nBREAKING CHANGE: old links do not open\nUpgrade: Back unloads.",
		"docs: web/dist is explained",
		"perf: web/dist is smaller\nUpgrade: Back unloads.",
		"An old title",
	), "v0.1.0", "v0.2.0")
	want := `## Before you upgrade

- **Breaking:** Old links do not open
- Back unloads.

## New

- **canvas:** Share what is on it (abc1234)
  - Press l.

## Fixed

- **server:** No null for edges (abc1234)

## Faster

- web/dist is smaller (abc1234)

## Changes

- An old title (abc1234)

<details>
<summary>Behind the scenes (1)</summary>

- docs: web/dist is explained (abc1234)

</details>

[All changes since v0.1.0](https://github.com/aerickson1337/graph-traverser/compare/v0.1.0...v0.2.0)

` + download
	if got != want {
		t.Errorf("got:\n%s", got)
	}
	if first := notes(commits("feat: x\nUpgrade: nothing"), "", "v0.1.0"); strings.Contains(first, "upgrade") || strings.Contains(first, "compare") {
		t.Errorf("the first release:\n%s", first)
	}
}

func TestCheckMessage(t *testing.T) {
	file := filepath.Join(t.TempDir(), "message")
	for message, good := range map[string]bool{
		"feat: x\n\nbody\n": true, "fixup! feat: x": true, "Merge branch 'x'": true,
		"X\n": false, "Revert \"feat: x\"": false, "": false,
	} {
		if err := os.WriteFile(file, []byte(message), 0o600); err != nil {
			t.Fatal(err)
		}
		if err := checkMessage(file); (err == nil) != good {
			t.Errorf("%q: %v", message, err)
		}
	}
}
