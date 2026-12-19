# graph-traverser

Browse and edit a live Gremlin graph in the browser. A modern take on graphexp:
one binary, nothing to install next to it, made for looking at what your
application wrote to a TinkerPop graph and fixing it.

- **Graph**: search vertices and edges by label, id or any property; focus on a vertex and expand from there
- **Connect**: select a vertex and drag the small circle next to it to another one
- **Edit**: create, change and delete vertices, edges and properties, with their exact Gremlin types
- **Live**: shows changes as they happen (within 3 seconds, and at once for its own; one read of the graph serves every open browser), marks what was added, changed or removed, and keeps a **history** with the old and new values
- **Table**, **Schema** (with a warning when one property has mixed types) and a **Gremlin console**
- **Export and import** as GraphSON 3, the format of TinkerPop's own `g.io()`
- **Test data**: export a schema, and fill a graph with made-up elements that fit one

## Install

### A binary (Linux, macOS, Windows)

Download the file for your system from the
[latest release](https://github.com/aerickson1337/graph-traverser/releases/latest).
There is one file per system, and it has the UI inside. On Linux or macOS:

```sh
VERSION=v0.1.0 OS=linux ARCH=amd64   # or OS=darwin; ARCH=arm64
base=https://github.com/aerickson1337/graph-traverser/releases/download/$VERSION
curl -fLO "$base/graph-traverser_${VERSION}_${OS}_${ARCH}.tar.gz" -O "$base/SHA256SUMS"
sha256sum -c --ignore-missing SHA256SUMS   # macOS: shasum -a 256 -c --ignore-missing SHA256SUMS
tar -xzf "graph-traverser_${VERSION}_${OS}_${ARCH}.tar.gz"
./graph-traverser_${VERSION}_${OS}_${ARCH}/graph-traverser -url ws://localhost:8182/gremlin
```

On Windows, download `graph-traverser_<version>_windows_amd64.exe` (or `_arm64`) and
run it with `-url`. Then open <http://localhost:8183>. The viewer waits for the
database, and reconnects when it restarts. See [Options](#options) for the rest.

### Docker

The image is `ghcr.io/aerickson1337/graph-traverser`, for linux/amd64 and arm64. It is
tagged `latest`, `0.1` and `0.1.0`. Against a Gremlin Server on the same machine:

```sh
docker run --rm -p 127.0.0.1:8183:8183 --add-host=host.docker.internal:host-gateway \
  -e GRAPH_TRAVERSER_URL=ws://host.docker.internal:8182/gremlin \
  ghcr.io/aerickson1337/graph-traverser
```

Next to a Gremlin Server, with Docker Compose (as in `docker-compose.yml`):

```yaml
  graph-traverser:
    image: ghcr.io/aerickson1337/graph-traverser
    environment:
      GRAPH_TRAVERSER_URL: ws://gremlin-server:8182/gremlin
    ports:
      - "127.0.0.1:8183:8183"
```

To open it to your LAN, put this in a `.env` file next to `docker-compose.yml`
and run `docker compose up -d` again. Everyone on the network can then edit the
graph and run scripts on the Gremlin Server:

```sh
GRAPH_TRAVERSER_BIND=0.0.0.0                  # IPv4 only, on purpose
GRAPH_TRAVERSER_ALLOW_HOST=box.example.lan    # only to use a name with a dot in it
```

### Other ways

- **With Go:** `go install github.com/aerickson1337/graph-traverser@latest`. No Node
  is needed, because the built UI is committed.
- **From source:** `go build .`, or `make build` to stamp the version. The
  [Develop](#develop) section covers changing the UI.
- **In the same container as Gremlin Server:** see
  [examples/all-in-one/Dockerfile](examples/all-in-one/Dockerfile). Everything after
  `--` is a command that the viewer starts and stops with it:

  ```dockerfile
  COPY --from=ghcr.io/aerickson1337/graph-traverser /graph-traverser /usr/local/bin/graph-traverser
  ENTRYPOINT ["graph-traverser", "--", "/docker-entrypoint.sh"]
  CMD ["conf/gremlin-server.yaml"]
  ```

Releases are reproducible: the same commit and Go version build the same bytes
(`make release`), so a download can be checked against the source.

## Inside your own Go program

Package [`viewer`](viewer/viewer.go) is the whole viewer as an `http.Handler`. Mount
it under any path, behind your own login, for example in a dev or staging admin
service. It needs Go 1.26 or later.

```go
import "github.com/aerickson1337/graph-traverser/viewer"

v, err := viewer.New(viewer.Options{
    URL:     "wss://my-cluster.cluster-xyz.us-east-1.neptune.amazonaws.com:8182/gremlin",
    Header:  sign, // func() http.Header, called for each new connection
    Console: viewer.ConsoleTraversals, // off unless you say so
    Caption: "name",                   // as -caption; the label if empty
    Logger:  logger,                   // slog.Default() if nil
    // Per request, within ReadOnly and Console: a Policy can only take away.
    Policy: viewer.PolicyFunc(func(r *http.Request, a viewer.Action) bool {
        return a == viewer.Edit && rbac.Has(r.Context(), "graph:edit")
    }),
})
if err != nil { ... } // a mistake in Options
defer v.Close()       // if something fails before Shutdown
mux.Handle("/tools/graph/", http.StripPrefix("/tools/graph", requireLogin(v)))
```

- **No login of its own, and reading is all or nothing:** whoever reaches it can read
  the whole graph. The actions a `Policy` decides are `Edit`, `Import`, `Generate` and
  `UseConsole`. Each one other than `Edit` needs `Edit` as well. The UI shows each user
  only what they may do.
- **The host-name check is off.** The standalone program refuses unknown host names,
  against DNS rebinding: a web page pointing a name of its own at your server to read
  the graph through a visitor's browser. Embedded, any name is accepted. A login with
  cookies or headers stops that, since the rebound page has neither. Without a login,
  check `r.Host` yourself, as [examples/neptune](examples/neptune/main.go) does.
- **Live updates and load:** the viewer reads up to `Limit` vertices, 2000 by default,
  every 3 seconds, and only while someone has the page open. Lower `Limit` for a busy
  shared cluster.
- **The API may still change** before 1.0, as the version number allows.

### Shutting down

Call `Shutdown` before your server's, with the same deadline. Browsers hold a request
open to the viewer, waiting for the graph to change, and `srv.Shutdown` would wait up
to 30 seconds for those.

```go
ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
defer cancel()
_ = v.Shutdown(ctx)   // answers held requests now, refuses new ones, waits for the rest
_ = srv.Shutdown(ctx)
```

`Shutdown` waits for the requests being answered, such as a large import, until `ctx`
ends. Then it cancels the rest and returns `ctx.Err()`. Either way it closes the
connection to the database before it returns. `Close` does the same at once, without
waiting.

### Errors

- **`New`** fails only for a mistake in `Options`, such as an empty `URL` or a negative
  `Limit`. Check `err != nil` at startup. There are no sentinel errors to compare with.
- **`Shutdown`** returns `ctx.Err()` if it had to cancel requests:
  `errors.Is(err, context.DeadlineExceeded)`.
- **Nothing else reaches your code.** What goes wrong while serving goes to the browser,
  as a status and `{"error": "..."}` in JSON, and the UI shows it. A database that
  cannot be reached is also logged to `Logger`, at Warn. To count or alert on errors,
  wrap the handler in middleware that records status codes:

  | Status | When |
  |---|---|
  | 400 | A request the viewer cannot read |
  | 403 | Not allowed: `ReadOnly`, `Policy`, the console off, or a write from another site |
  | 404 | The element is gone |
  | 409 | Someone else changed it first; the UI offers to overwrite |
  | 422 | The Gremlin server refused the query |
  | 500 | An answer that could not be encoded, which is a bug |
  | 503 | The Gremlin server cannot be reached, or the viewer is shutting down |

### In a frame

The viewer is a page of its own. To show it inside another page, such as an admin
dashboard with its own navigation around it, list the pages that may frame it. By
default none may, against clickjacking.

```go
FrameAncestors: []string{"'self'"},                     // pages of the same origin
FrameAncestors: []string{"https://admin.example.com"},  // or a dashboard elsewhere
```

The standalone program has the same as `-frame-ancestors`. A dashboard on another site
also needs your login's cookie to be `SameSite=None; Secure`, or the browser leaves it
out of requests from the frame.

### Examples

- **[examples/embed](examples/embed/main.go):** a program that mounts the viewer under
  `/tools/graph/` with three roles, and shuts down as above. The e2e tests drive it.
- **[examples/neptune](examples/neptune/main.go), experimental:** Amazon Neptune with
  IAM authentication. It signs each connection with SigV4, using the AWS SDK in a module
  of its own, so graph-traverser does not depend on it. It has not been run against a
  real cluster yet. Neptune has no list cardinality and runs no Groovy, so give it
  `ConsoleTraversals` and single or set properties; the UI still offers list.

## Try it on real data

Airports and their routes, the Northwind shop, Grateful Dead songs, and TinkerPop's
small example, each in a viewer of its own:

```sh
cd examples/datasets && docker compose up -d --build
```

The `.env` settings above work there too, in a `.env` of its own. To put them on the
internet for others to play with, behind a password, see [demo/](demo/README.md).

| | | Vertices | Edges |
|---|---|---|---|
| <http://localhost:8184> | Air routes, small | 47 | 1,390 |
| <http://localhost:8185> | Air routes, all; more than the viewer loads at once | 3,749 | 57,645 |
| <http://localhost:8186> | Northwind: orders, products, customers | 1,047 | 4,807 |
| <http://localhost:8187> | Grateful Dead: songs and who wrote and sang them | 808 | 8,049 |
| <http://localhost:8188> | People and the software they made, from the TinkerPop manual | 6 | 6 |

## Searching

Plain text looks in labels, ids, and the names and values of properties. A term looks
in one place, and several have to fit together. Press Shift+Enter to show everything
that matches on the graph.

| | |
|---|---|
| `status:packed` | The value contains the text. Also `label:person` and `id:42` |
| `name:="Ada Moss"` | The value is exactly this, apart from upper and lower case |
| `age:>30` `joined:<2026-01-31` | More or less than a number or a date |
| `email:` | There is any value |

A name that no loaded element has is taken as plain text, so `10:30` works as it is.

## The history

The panel at the bottom shows what the page saw, since it was opened. It is not a log of
the database, so:

- A value that changed twice within 3 seconds shows only the last change.
- Nobody looks while the tab is in the background, Live is off or the connection is
  gone. Those times are striped, and what changed then is listed at the end of them.
- Of a graph above the limit, it covers the part that is loaded.
- It is gone when the page is reloaded. **Save as file** keeps it, as JSON.

Something that was removed can still be looked at there, and a vertex can be created again,
without its edges.

## Options

Each flag also has an environment variable: `-read-only` is `GRAPH_TRAVERSER_READ_ONLY`.

| Flag | Default | |
|---|---|---|
| `-url` | `ws://localhost:8182/gremlin` | Gremlin endpoint, `ws://` or `wss://` |
| `-listen` | `127.0.0.1:8183` | Address to serve on. The Docker image uses `0.0.0.0:8183` |
| `-read-only` | off | Refuse every change. Also turns the console off, since a script can change anything |
| `-console` | `groovy` | What the console runs. `traversals` is Gremlin and no other code, and `off` is nothing |
| `-limit` | `2000` | Most vertices to load at once. Above it, use search and Expand |
| `-caption` | the label | What to write under vertices: property keys to try in order, and `label=key` for one label, as in `name,code` or `airport=code,name`. `(id)` and `(label)` work as keys. Each user can still choose per label in the sidebar |
| `-source` | `g` | Traversal source |
| `-username` | | With `GRAPH_TRAVERSER_PASSWORD` |
| `-skip-tls-verify` | off | For self-signed `wss://` certificates |
| `-query-timeout` | `30s` | |
| `-allow-host` | | Domain names to accept, for use behind a proxy |
| `-frame-ancestors` | none | Pages that may show the viewer in a frame, as `'self'` or `https://admin.example.com`, separated by spaces |

## Good to know

- **There is no login.** Whoever can open the page can change the graph, and the
  console runs scripts on the Gremlin Server, unless you start the viewer with
  `-console traversals`. Even then, `g.io()` reads and writes files there. Keep it on
  localhost or a network you trust. Other websites cannot reach it through your browser: requests from
  foreign origins and unknown host names are refused.
- **Saving writes only the properties you edited.** If your application changed
  one of those in the meantime, the viewer asks before it overwrites it.
- **Many people can edit at once.** If two changes collide, one is refused with a message.
  A plain TinkerGraph is not made for that, though: under heavy use, edges can end up
  attached on one side only. TinkerTransactionGraph does not have that problem.
- **A label cannot be changed** once an element exists; that is how TinkerPop works.
  Use Duplicate with another label.
- **Replacing the graph on import** deletes the old one first. If the import then
  fails, the old graph is put back. An import that only adds is undone if it fails.
- **Some Java types cannot be read** from outside the JVM or by the Gremlin driver:
  `Instant`, `LocalDate`, `Character`, enums, arrays and your own classes. They are
  shown as text and cannot be edited, and saving the rest of the element leaves
  them alone. An export says which ones it would leave out. If a property has such
  a value somewhere, lists, maps and `NaN` under the same name are shown as text too.
- Made for TinkerPop 3.7, and tested with Gremlin Server 3.7.4 on TinkerGraph
  and TinkerTransactionGraph. It uses standard traversals, but Neptune,
  JanusGraph and other TinkerPop versions are untested.

## Schemas and test data

In the Schema view, **Export schema** downloads the labels, properties, types,
connections and counts of the graph, and none of its values. **Generate test data**
makes up elements that fit the schema of the graph or of a file, in the same
proportions, next to what is there. The same seed gives the same data, apart from
dates, which lie in the last two years. A file can also be written by hand; counts may be left out:

```json
{
  "format": "graph-traverser/schema", "version": 1,
  "vertices": [
    {"label": "person", "count": 30, "props": [{"key": "email", "types": {"string": 1}}]},
    {"label": "team", "count": 5}
  ],
  "edges": [{"label": "member_of", "props": [{"key": "since", "types": {"date": 1}}]}],
  "connections": [{"from": "person", "edge": "member_of", "to": "team", "count": 30}]
}
```

## Develop

```sh
make check       # linting, types and unit tests, Go and TypeScript; no server needed
make hooks       # run `make check` before every commit
make web         # build the UI into web/dist, which the binary embeds
make api         # after a change to what the API sends: web/src/api.gen.ts
make test-ui     # the UI in Chrome, against a stand-in for the server
make dev         # serve web/ on :5183 with live reload, using the viewer on :8183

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
| `test/unit`, `test/ui`, `test/e2e` | Browser tests, from small to whole |

The UI in `web/src` is TypeScript, which Vite builds into `web/dist`. `web/dist` is
committed, so `go build` and `go install` need no Node; after a change to the UI, run
`make web` and commit what it builds. `make check` fails if `web/dist` is not what the
sources build to. The types of what the API sends are generated from the Go types into
`web/src/api.gen.ts`, and `make check` fails if they differ, too.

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
  come from npm, at the exact versions in `package.json`. The build writes their
  licenses, and those of what they depend on, to `web/dist/licenses.txt`.
- `licenses/go.txt` holds those of the Go modules. After a change to `go.mod`, run
  `make licenses`; `make check` fails until then.
- The example datasets are downloaded, not part of the repository: air routes (Apache
  2.0), Northwind (MIT, Microsoft), and the two that ship with Gremlin Server (Apache
  2.0). `examples/datasets/fetch.sh` downloads them, into the image of the database
  when it is built, with their licenses in `/datasets/licenses`.
