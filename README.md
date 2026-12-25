# graph-traverser

Browse, edit and watch a live Gremlin graph in your browser. A modern take on graphexp:
one binary, nothing to install next to it, made for looking at what your application
wrote to a TinkerPop graph, and fixing it.

**Documentation: <https://aerickson1337.github.io/graph-traverser/>**, with tutorials,
how-to guides, reference and explanations. Its source is in [`docs/`](docs/).

- **Find and follow:** search vertices and edges by label, id or any property, focus on
  a vertex, and expand from there.
- **Edit with exact types:** create, change and delete vertices, edges and properties,
  with their Gremlin types. A save writes only what you changed.
- **Live:** shows changes from any program within seconds, and keeps a history with the
  old and the new values.
- **Table, Schema and a Gremlin console**, with a warning when one property has mixed
  types.
- **Views for large graphs:** open only the last week, or one customer, with what belongs
  to it. Everyone who has a view open shares one read of the database.
- **Files:** export and import GraphSON 3, the format of TinkerPop's own `g.io()`.
  Export a schema, and fill a graph with made-up data that fits it.
- **For coding agents, and your terminal:** `schema`, `find`, `check`, `query` and
  `changes -- go test ./store` say in a few lines what is in the graph, and what your code
  did to it. Coding agents can use them too.
- **Inside your Go program:** package [`viewer`](viewer/viewer.go) is the whole viewer as
  an `http.Handler`, for behind your own login. Please remember this is primarily a developer tool, not a generic graph UI. If you do not configure it correctly and hand it to a naive user bad things can happen. 

## Quick start

Download the binary for your system from the
[latest release](https://github.com/aerickson1337/graph-traverser/releases/latest), or
install it with Go (`go install github.com/aerickson1337/graph-traverser@latest`), and
point it at a Gremlin Server:

```sh
graph-traverser -url ws://localhost:8182/gremlin
```

Then open <http://localhost:8183>. The image is `ghcr.io/aerickson1337/graph-traverser`.
[Install graph-traverser](https://aerickson1337.github.io/graph-traverser/how-to/install/)
has every way, with checksums, and
[Run it with Docker](https://aerickson1337.github.io/graph-traverser/how-to/docker/) the
image's.

The viewer has no login. Keep it on localhost or a network you trust:
[Share it on your network](https://aerickson1337.github.io/graph-traverser/how-to/share-lan/)
says what to lock down first.

## Try it on real data

Airports and their routes, the Northwind shop, Grateful Dead songs, and TinkerPop's
small example, each in a viewer of its own:

```sh
cd examples/datasets && docker compose up -d --build
```

The Northwind shop is then at <http://localhost:8186>. The tutorial
[Explore your first graph](https://aerickson1337.github.io/graph-traverser/tutorials/first-look/)
starts here, and [Example datasets](https://aerickson1337.github.io/graph-traverser/reference/datasets/)
lists them all.

## Develop

```sh
make check       # linting, types and unit tests, Go and TypeScript; no server needed
make hooks       # run `make check` before every commit, and check its message
make web         # build the UI into web/dist, which the binary embeds
make api         # after a change to what the API sends: web/src/api.gen.ts
make test-ui     # the UI in Chrome, against a stand-in for the server
make dev         # serve web/ on :5183 with live reload, using the viewer on :8183
make release-notes  # what the notes of the next release would say
make docs        # serve the documentation site on :8000 (docs/, Zensical)
make docs-check  # build it strictly, and check its pictures, links and Go example
make docs-shots  # draw its pictures and clips again from the real app

# Against a real server. These EMPTY the graph they are pointed at:
docker run -d -p 127.0.0.1:18182:8182 tinkerpop/gremlin-server:3.7.4
export GRAPH_TRAVERSER_TEST_URL=ws://localhost:18182/gremlin
make test-live   # the Go code
make test-e2e    # what a person does, from the browser to the database
```

Linting needs golangci-lint v2.14.0 and Node 24. The browser tests use the Chrome
that is installed, or the one at `CHROME_PATH`; a failed one leaves a trace in
`test-results/`, for `npx playwright show-trace`.

| | |
|---|---|
| `internal/graph` | The model: typed values, elements, edits and conflicts, schemas. Knows no database |
| `internal/gremlin` | Reads and changes a graph on a Gremlin Server |
| `internal/graphson`, `internal/sample` | Files, and made-up data for a schema |
| `internal/server` | The JSON API and who may use it |
| `web/src/model` | What the browser knows, and what changed |
| `web/src/graph`, `panel`, `dock`, `views`, `top` | The canvas, the pane on the right, the panels at the bottom, the other views, the top bar |
| `internal/inspect` | What the terminal commands say about a graph: changes, hints, data that stands out |
| `evals` | Problems with a graph that measure what the commands do for a coding agent. See [its README](evals/README.md) |
| `test/unit`, `test/ui`, `test/e2e` | Browser tests, from small to whole |

The UI in `web/src` is TypeScript, which Vite builds into `web/dist`. `web/dist` is
committed, so `go build` and `go install` need no Node; after a change to the UI, run
`make web` and commit what it builds. `make check` fails if `web/dist` is not what the
sources build to. The types of what the API sends are generated from the Go types into
`web/src/api.gen.ts`, and `make check` fails if they differ, too.

Commit messages are [Conventional Commits](https://www.conventionalcommits.org), and the
release notes are made from them. What to know before an upgrade goes in a line that starts
with `BREAKING CHANGE:` or `Upgrade:`. [AGENTS.md](AGENTS.md) has the rules, for people too.
CI checks them, and the hook of `make hooks` checks the title. `make release-notes` prints the
notes that the next release would have.

To release: tag a commit on main (`git tag v0.1.0 && git push origin v0.1.0`).
Development and CI happen on a private Gitea, which mirrors main and the tags to
GitHub. On a tag, both build the same files with `make release` and publish a release:
Gitea keeps its newest 5, GitHub keeps them all and also pushes the image to
`ghcr.io/aerickson1337/graph-traverser` (linux/amd64 and arm64). A tag with a `-` in
it, like `v0.2.0-rc.1`, is a pre-release, and does not move the image's `latest`.

### Licenses

graph-traverser is MIT. Everything built into it is MIT, BSD or Apache 2.0, apart from
the two typefaces (SIL Open Font License, which lets them be bundled with any program).
`graph-traverser licenses` prints all their licenses and notices, which must come with
every copy of the binary or the image. The image adds only Alpine's list of CA
certificates (Mozilla's, MPL 2.0).

- Cytoscape.js and its fCoSE layout, and the typefaces Space Grotesk and JetBrains Mono,
  come from npm, at the exact versions in `package.json`. The documentation site bundles
  the same two typefaces, with their licenses in `docs/assets/fonts`. The build writes their
  licenses, and those of what they depend on, to `web/dist/licenses.txt`.
- `licenses/go.txt` holds those of the Go modules. After a change to `go.mod`, run
  `make licenses`; `make check` fails until then.
- The example datasets are downloaded, not part of the repository: air routes (Apache
  2.0), Northwind (MIT, Microsoft), and the two that ship with Gremlin Server (Apache
  2.0). `examples/datasets/fetch.sh` downloads them, into the image of the database
  when it is built, with their licenses in `/datasets/licenses`.
