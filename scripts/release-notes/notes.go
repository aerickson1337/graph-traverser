package main

import (
	"fmt"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"
)

const repository = "https://github.com/aerickson1337/graph-traverser"

// sections are the headings for what someone who upgrades can notice. A title without a
// type, as all had before v0.11.0, is under Changes.
var sections = []struct{ kind, heading string }{
	{"feat", "New"}, {"fix", "Fixed"}, {"perf", "Faster"}, {"", "Changes"},
}

const download = "## Checking a download\n\n" +
	"The same commit and Go version build the same bytes (`make release`).\n\n" +
	"```sh\nsha256sum -c --ignore-missing SHA256SUMS\n```\n"

// notes writes what a release has, newest first. prev is the release before it, if any.
func notes(commits []commit, prev, tag string) string {
	var b strings.Builder
	section(&b, "Before you upgrade", toKnow(commits))
	for _, s := range sections {
		var items []string
		for _, c := range commits {
			if c.kind == s.kind {
				items = append(items, item(c))
			}
		}
		section(&b, s.heading, items)
	}
	var rest []string
	for _, c := range commits {
		if c.kind != "" && !c.noticed() {
			rest = append(rest, fmt.Sprintf("- %s: %s (%s)", c.kind, scoped(c), c.hash))
		}
	}
	if len(rest) > 0 {
		fmt.Fprintf(&b, "<details>\n<summary>Behind the scenes (%d)</summary>\n\n%s\n\n</details>\n\n", len(rest), strings.Join(rest, "\n"))
	}
	if prev != "" && strings.HasPrefix(tag, "v") {
		fmt.Fprintf(&b, "[All changes since %s](%s/compare/%s...%s)\n\n", prev, repository, prev, tag)
	}
	return b.String() + download
}

func section(b *strings.Builder, heading string, items []string) {
	if len(items) > 0 {
		fmt.Fprintf(b, "## %s\n\n%s\n\n", heading, strings.Join(items, "\n"))
	}
}

// toKnow lists what to know before an upgrade, first what no longer works.
func toKnow(commits []commit) []string {
	var breaking, other []string
	add := func(list []string, line string) []string {
		if slices.Contains(list, line) {
			return list
		}
		return append(list, line)
	}
	for _, c := range commits {
		for _, s := range c.breaking {
			breaking = add(breaking, "- **Breaking:** "+sentence(s))
		}
		for _, s := range c.upgrade {
			if !nothing(s) {
				other = add(other, "- "+sentence(s))
			}
		}
	}
	return append(breaking, other...)
}

func item(c commit) string {
	lines := []string{fmt.Sprintf("- %s (%s)", scoped(c), c.hash)}
	for _, d := range c.details {
		lines = append(lines, "  - "+d)
	}
	return strings.Join(lines, "\n")
}

func scoped(c commit) string {
	if c.scope == "" {
		return sentence(c.subject)
	}
	return "**" + c.scope + ":** " + sentence(c.subject)
}

// sentence starts with a capital letter, unless it starts with a name such as web/dist.
func sentence(s string) string {
	first, size := utf8.DecodeRuneInString(s)
	word, _, _ := strings.Cut(s, " ")
	if strings.ContainsAny(word, "/._-=`") {
		return s
	}
	return string(unicode.ToUpper(first)) + s[size:]
}
