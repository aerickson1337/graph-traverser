// Command release-notes makes a release's notes from the commit messages, which are
// Conventional Commits, and checks the messages of a branch. scripts/release-notes.sh
// runs it.
package main

import (
	"context"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"strings"
)

func main() {
	if err := run(context.Background(), os.Args[1:]); err != nil {
		_, _ = fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(ctx context.Context, args []string) error {
	switch {
	case len(args) == 2 && args[0] == "--check":
		commits, err := log(ctx, args[1]+"..HEAD")
		if err != nil {
			return err
		}
		if found := problems(commits); len(found) > 0 {
			return errors.New(strings.Join(found, "\n\n"))
		}
		return nil
	case len(args) == 2 && args[0] == "--check-message":
		return checkMessage(args[1])
	case len(args) == 1 && !strings.HasPrefix(args[0], "-"):
		return release(ctx, args[0])
	}
	return errors.New("usage: scripts/release-notes.sh <tag> | --check <base> | --check-message <file>")
}

// checkMessage is for the commit-msg hook, where git makes some titles itself.
func checkMessage(file string) error {
	text, err := os.ReadFile(file) //nolint:gosec // the file is the one git names
	if err != nil {
		return err
	}
	title, _, _ := strings.Cut(strings.TrimSpace(string(text)), "\n")
	for _, own := range []string{"Merge ", "fixup! ", "squash! ", "amend! "} {
		if strings.HasPrefix(title, own) {
			return nil
		}
	}
	if problem := titleProblem(title); problem != "" {
		return errors.New(problem)
	}
	return nil
}

func release(ctx context.Context, tag string) error {
	args := []string{"describe", "--tags", "--abbrev=0"}
	if !strings.Contains(tag, "-") {
		args = append(args, "--exclude", "*-*") // a release has what its pre-releases had
	}
	span := tag
	prev, err := git(ctx, append(args, tag+"^")...)
	if err != nil {
		prev = "" // the first release
	} else {
		span = prev + ".." + tag
	}
	commits, err := log(ctx, span)
	if err != nil {
		return err
	}
	fmt.Print(notes(commits, prev, tag))
	return nil
}

// log reads the commits of a range, newest first.
func log(ctx context.Context, span string) ([]commit, error) {
	out, err := git(ctx, "log", "--no-merges", "--format=%h%x00%s%x00%b%x01", span, "--")
	if err != nil {
		return nil, err
	}
	var commits []commit
	for entry := range strings.SplitSeq(out, "\x01") {
		if parts := strings.SplitN(strings.TrimSpace(entry), "\x00", 3); len(parts) == 3 {
			commits = append(commits, parse(parts[0], parts[1], parts[2]))
		}
	}
	return commits, nil
}

func git(ctx context.Context, args ...string) (string, error) {
	out, err := exec.CommandContext(ctx, "git", args...).Output() //nolint:gosec // only git, with a tag or a branch
	if e, ok := errors.AsType[*exec.ExitError](err); ok {
		return "", fmt.Errorf("git %s: %s", args[0], strings.TrimSpace(string(e.Stderr)))
	}
	return strings.TrimSpace(string(out)), err
}
