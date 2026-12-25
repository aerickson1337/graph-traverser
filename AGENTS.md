# For coding agents

How to build, test and release is in the [README](README.md), under Develop.

- After a change to the UI in `web/src`, run `make web` and commit `web/dist`.
- Run `make check` before you push.

## Commit messages

They are [Conventional Commits](https://www.conventionalcommits.org), and the release
notes are made from them. CI refuses others.

```text
feat(canvas): share what is on the canvas as a link

It holds the steps and not a copy, so it stays short.

- Share (l) copies a link that shows the same canvas elsewhere.

BREAKING CHANGE: Links with an edge in #id= no longer open. Write #edge= in them.
Upgrade: On a large graph, Back unloads what a step had loaded.
```

- The types are `feat`, `fix`, `perf`, `docs`, `refactor`, `test`, `build`, `ci`, `chore`,
  `style` and `revert`. The scope is optional.
- Write the title for someone who uses the program. It is in the notes as it is.
- A list in the body is in the notes too, if the type is `feat`, `fix` or `perf`. Keep what
  only developers want to know out of the list: write it as prose, or as its own commit.
- `BREAKING CHANGE:` says what no longer works, and what to do instead. `Upgrade:` says what
  works in another way. The notes start with both.
- A pull request with a `feat`, `fix` or `perf` needs one of the two. If whoever upgrades has
  nothing to know, write `Upgrade: nothing`. Do not use it to get past CI: look at what
  someone with links, scripts, saved settings or a large graph would notice.
