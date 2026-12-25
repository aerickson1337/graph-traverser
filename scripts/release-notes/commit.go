package main

import (
	"fmt"
	"regexp"
	"slices"
	"strings"
)

// commit is what a message says, as a Conventional Commit
// (https://www.conventionalcommits.org).
type commit struct {
	hash     string
	kind     string // feat, fix and so on, or nothing for a title without one
	scope    string
	subject  string
	details  []string // the list in the body
	breaking []string // what no longer works
	upgrade  []string // what else to know before an upgrade, or "nothing"
}

// kinds are the types a title can start with. Someone who upgrades notices the first three.
var kinds = []string{"feat", "fix", "perf", "docs", "refactor", "test", "build", "ci", "chore", "style", "revert"}

var (
	titleForm  = regexp.MustCompile(`^([a-z]+)(?:\(([^()]+)\))?(!)?: (\S.*)$`)
	footerForm = regexp.MustCompile(`^(BREAKING[ -]CHANGE|[A-Za-z][A-Za-z-]*)(?:: *| #)(.*)$`)
	itemForm   = regexp.MustCompile(`^[-*] +(.*)$`)
)

func parse(hash, title, body string) commit {
	c := commit{hash: hash, subject: strings.TrimSpace(title)}
	m := titleForm.FindStringSubmatch(c.subject)
	if len(m) > 0 && slices.Contains(kinds, m[1]) {
		c.kind, c.scope, c.subject = m[1], m[2], m[4]
	}
	c.read(body)
	if c.kind != "" && m[3] == "!" && len(c.breaking) == 0 {
		c.breaking = []string{c.subject}
	}
	return c
}

// read takes the list and the footers from a body. An item goes on in the lines that are
// indented, and a footer until a blank line or the next footer. A line inside of prose is
// no footer, whatever it starts with: a sentence can wrap there.
func (c *commit) read(body string) {
	var into *[]string // what the next line can add to
	footer, prose := false, false
	for line := range strings.Lines(body) {
		line = strings.TrimRight(line, " \t\r\n")
		text := strings.TrimSpace(line)
		if m := itemForm.FindStringSubmatch(line); m != nil && !footer {
			c.details = append(c.details, m[1])
			into, prose = &c.details, false
		} else if m := footerForm.FindStringSubmatch(line); m != nil && !prose {
			into, footer = c.footer(m[1]), true
			*into = append(*into, m[2])
		} else if into != nil && text != "" && (footer || text != line) {
			last := &(*into)[len(*into)-1]
			*last = strings.TrimSpace(*last + " " + text)
		} else {
			into, footer, prose = nil, false, text != ""
		}
	}
	blank := func(s string) bool { return strings.TrimSpace(s) == "" }
	c.breaking, c.upgrade = slices.DeleteFunc(c.breaking, blank), slices.DeleteFunc(c.upgrade, blank)
}

// footer returns where the text of a footer goes: nowhere, for one that the notes do not use.
func (c *commit) footer(name string) *[]string {
	switch name {
	case "BREAKING CHANGE", "BREAKING-CHANGE":
		return &c.breaking
	case "Upgrade":
		return &c.upgrade
	}
	return new([]string)
}

// noticed reports whether someone who upgrades can notice the commit.
func (c *commit) noticed() bool { return slices.Contains(kinds[:3], c.kind) }

func nothing(s string) bool { return strings.EqualFold(strings.TrimSuffix(s, "."), "nothing") }

// titleProblem says what is wrong with a title, or nothing.
func titleProblem(title string) string {
	if parse("", title, "").kind != "" {
		return ""
	}
	return fmt.Sprintf("%q is not a Conventional Commit. Write \"type: what changes\" or \"type(scope): what changes\", where type is one of %s.",
		title, strings.Join(kinds, ", "))
}

// problems says what is wrong with the messages of a branch.
func problems(commits []commit) []string {
	var out []string
	noticed, said := false, false
	for _, c := range commits {
		if c.kind == "" {
			out = append(out, c.hash+": "+titleProblem(c.subject))
		}
		noticed = noticed || c.noticed()
		said = said || len(c.breaking)+len(c.upgrade) > 0
	}
	if noticed && !said {
		out = append(out, `No commit says what to know before an upgrade. End a message with one of these:

  BREAKING CHANGE: Links with an edge in #id= no longer open. Write #edge= in them.
  Upgrade: Back unloads what a step had loaded.
  Upgrade: nothing

The first is for what no longer works, the second for what works in another way, and
the third if whoever upgrades has nothing to know.`)
	}
	return out
}
