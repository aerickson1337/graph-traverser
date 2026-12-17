# graph-traverser

Browse and edit a live Gremlin graph in the browser. A modern take on graphexp:
one binary, nothing to install next to it, made for looking at what your
application wrote to a TinkerPop graph and fixing it.

- **Graph**: search vertices and edges by label, id or any property; focus on a vertex and expand from there
- **Connect**: select a vertex and drag the small circle next to it to another one
- **Edit**: create, change and delete vertices, edges and properties, with their exact Gremlin types
- **Live**: checks for changes every 3 seconds and marks what was added, changed or removed
- **Table**, **Schema** (with a warning when one property has mixed types) and a **Gremlin console**
- **Export and import** as GraphSON 3, the format of TinkerPop's own `g.io()`

## Run it

Next to a Gremlin Server, with Docker Compose (see `docker-compose.yml`):

```yaml
  graph-traverser:
    image: graph-traverser            # docker build -t graph-traverser .
    environment:
      GRAPH_TRAVERSER_URL: ws://gremlin-server:8182/gremlin
    ports:
      - "127.0.0.1:8183:8183"
```

Then open <http://localhost:8183>. The viewer waits for the database, and
reconnects when it restarts.

To open it to your LAN, put this in a `.env` file next to `docker-compose.yml`
and run `docker compose up -d` again. Everyone on the network can then edit the
graph and run scripts on the Gremlin Server:

```sh
GRAPH_TRAVERSER_BIND=0.0.0.0                  # IPv4 only, on purpose
GRAPH_TRAVERSER_ALLOW_HOST=box.example.lan    # only to use a name with a dot in it
```

As a plain binary:

```sh
go install github.com/aerickson1337/graph-traverser@latest   # or: go build .
graph-traverser -url ws://localhost:8182/gremlin
```

In the same container as Gremlin Server: see `examples/all-in-one/Dockerfile`.
Everything after `--` is a command that the viewer starts, and stops with:

```dockerfile
COPY --from=graph-traverser /graph-traverser /usr/local/bin/graph-traverser
ENTRYPOINT ["graph-traverser", "--", "/docker-entrypoint.sh"]
CMD ["conf/gremlin-server.yaml"]
```

## Try it on real data

Airports and their routes, the Northwind shop, and Grateful Dead songs, each in a
viewer of its own:

```sh
cd examples/datasets && ./fetch.sh && docker compose up -d
```

The `.env` settings above work there too, in a `.env` of its own.

| | | Vertices | Edges |
|---|---|---|---|
| <http://localhost:8184> | Air routes, small | 47 | 1,390 |
| <http://localhost:8185> | Air routes, all; more than the viewer loads at once | 3,749 | 57,645 |
| <http://localhost:8186> | Northwind: orders, products, customers | 1,047 | 4,807 |
| <http://localhost:8187> | Grateful Dead: songs and who wrote and sang them | 808 | 8,049 |

## Options

Each flag also has an environment variable: `-read-only` is `GRAPH_TRAVERSER_READ_ONLY`.

| Flag | Default | |
|---|---|---|
| `-url` | `ws://localhost:8182/gremlin` | Gremlin endpoint, `ws://` or `wss://` |
| `-listen` | `127.0.0.1:8183` | Address to serve on. The Docker image uses `0.0.0.0:8183` |
| `-read-only` | off | Refuse every change. Also turns the console off, since a script can change anything |
| `-limit` | `2000` | Most vertices to load at once. Above it, use search and Expand |
| `-source` | `g` | Traversal source |
| `-username` | | With `GRAPH_TRAVERSER_PASSWORD` |
| `-skip-tls-verify` | off | For self-signed `wss://` certificates |
| `-query-timeout` | `30s` | |
| `-allow-host` | | Domain names to accept, for use behind a proxy |

## Good to know

- **There is no login.** Whoever can open the page can change the graph, and the
  console runs scripts on the Gremlin Server. Keep it on localhost or a network
  you trust. Other websites cannot reach it through your browser: requests from
  foreign origins and unknown host names are refused.
- **Saving writes only the properties you edited.** If your application changed
  one of those in the meantime, the viewer asks before it overwrites it.
- **A label cannot be changed** once an element exists; that is how TinkerPop works.
  Use Duplicate with another label.
- **Replacing the graph on import** deletes the old one first. If the import then
  fails, the old graph is put back.
- Made for TinkerPop 3.7, and tested with Gremlin Server 3.7.4 on TinkerGraph
  and TinkerTransactionGraph. It uses standard traversals, but Neptune,
  JanusGraph and other TinkerPop versions are untested.

## Develop

```sh
make check       # linting and unit tests, Go and JavaScript; no server needed
make hooks       # run `make check` before every commit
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

The UI in `web/` is plain JavaScript modules with no build step; rebuild the
binary to pick up a change. `web/vendor` holds Cytoscape.js and its fCoSE layout
(MIT, see `LICENSES.txt`).
