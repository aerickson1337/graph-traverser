# HTTP API

The HTTP endpoints that the viewer serves, what guards them, and the headers and status
codes of its answers. The same API is served by the program and by the
[Go package](go-viewer.md).

!!! warning "An internal API"
    This is the API of the viewer's own UI. It is not a public API, and it may change in
    any version before 1.0. It is documented for health checks, proxies, monitoring and
    small scripts.

## Endpoints

Paths are relative to where the viewer is served. Behind `http.StripPrefix`, they are
relative to the prefix.

| Method | Path | Does | Needs |
|---|---|---|---|
| `GET` | `/` and files under it | The UI | |
| `GET` | `/healthz` | Answers `ok` with `200`. It does not check the database. | |
| `GET` | `/api/info` | Describes the viewer, and what this request may do. See [/api/info](#api-info). | |
| `GET` | `/api/graph` | The graph, up to the vertex limit. See [/api/graph](#api-graph). | |
| `GET` | `/api/schema` | The schema of the graph, with an `ETag`. | |
| `GET` | `/api/export` | The whole graph as a GraphSON file. With `?partial=true`, it leaves out values that the file has no form for. | |
| `GET` | `/api/export/schema` | The schema as a file. | |
| `POST` | `/api/subgraph` | Some vertices and the edges between them, and with `expand` the neighbours of one vertex. With `known`, the `ETag` of an earlier answer, it gives `204` if the answer would be the same. | |
| `POST` | `/api/view` | Takes a view that someone made in the browser, and returns its `id` for `/api/graph` and `/api/subgraph`. See [Views](#views). | Console |
| `POST` | `/api/search` | Searches the whole graph: at most 50 vertices and 50 edges, and the ends of those edges. | |
| `POST` | `/api/delete/preview` | How many edges would go with some vertices. | |
| `POST` | `/api/schema/read` | Checks a schema file, and returns it as `/api/schema` would. | |
| `POST` | `/api/vertex` | Creates a vertex. | Edit |
| `POST` | `/api/edge` | Creates an edge. | Edit |
| `POST` | `/api/update` | Changes the properties of a vertex or an edge. | Edit |
| `POST` | `/api/delete` | Deletes vertices with their edges, and edges. | Edit |
| `POST` | `/api/import` | Adds the elements of a GraphSON file. `?replace=true` deletes the graph first. `?ids=new` lets the graph give new ids. | Edit and Import |
| `POST` | `/api/generate` | Adds made-up test data for a schema. | Edit and Generate |
| `POST` | `/api/console` | Runs a query in the console. | Edit and UseConsole |

"Needs" names the actions of [Go package viewer](go-viewer.md). A read needs no
permission: whoever reaches the viewer can read the whole graph. An endpoint that needs an
action answers `403`:

- always, in a read-only viewer
- for `/api/console` and `/api/view`, when the console is off
- when a `Policy` refuses the action, in the Go package

The formats of the files are in [File formats](files.md).

### The console

`POST /api/console` takes `{"query": "..."}` and runs it as the console of the viewer
does: any Groovy script in `groovy` mode, a traversal alone in `traversals` mode. A script
that calls this endpoint can do whatever the console can. In `groovy` mode, that is any
code on the Gremlin server.

```sh
curl -s -X POST -H 'Content-Type: application/json' \
  -d '{"query": "g.V().groupCount().by(label)"}' http://localhost:8184/api/console
```

Against the small air routes graph of the [example datasets](datasets.md), the answer is:

```json
{"items":[{"t":"map","v":[[{"t":"string","v":"airport"},{"t":"long","v":"46"}],[{"t":"string","v":"version"},{"t":"long","v":"1"}]]}],"total":1,"truncated":false,"millis":6}
```

`items` holds at most 1000 results. `total` is the number of all results, and
`truncated` is `true` when `items` holds fewer. `millis` is the time the query took.

Each value is `{"t": type, "v": value}`. Scalars travel as text next to their type, so a
`long` keeps all its digits. The types are those of [Property types](types.md), and
`vertex`, `edge`, `property` and `path` for results of those kinds.

Lists, sets and maps can be inside each other, to about 100 lists or 66 maps. The viewer
refuses a request with more.

## /api/info {#api-info}

| Field | Type | Means |
|---|---|---|
| `url` | string | The Gremlin URL, without a user, a password or a query. Empty if the address is hidden. |
| `hidden` | list | The parts of the page that this request does not get: `table`, `schema`, `history`, `export`, `address`. See [Hidden parts](options.md#hidden-parts). |
| `colors` | object | The [colors of labels](../how-to/colors.md), from label to color. Empty if none has one of its own. |
| `source` | string | The traversal source |
| `readOnly` | bool | `true` if this request may not edit |
| `console` | `"groovy"`, `"traversals"` or `"off"` | What the console runs for this request. `off` if it may not use the console. |
| `import` | bool | Whether this request may import files |
| `generate` | bool | Whether this request may generate test data |
| `caption` | object | The default captions: `keys`, a list, and `byLabel`, a map from label to key |
| `limit` | number | The most vertices loaded at once |
| `neighbors` | number | The most neighbours added at once: 200 |
| `views` | list | The [views](views.md) to choose from, in order. The whole graph is one of them if it is offered. |
| `version` | string | The version of graph-traverser |
| `connected` | bool | Whether the graph can be read: the Gremlin server answers, and knows the traversal source |
| `transactions` | bool | Whether the graph supports transactions |
| `error` | string | Why it is not connected. Left out when `connected` is `true`. |

`/api/info` always answers `200`. To find out whether the viewer can reach the database,
read `connected`. The viewer waits at most 15 seconds for the database here.

```sh
curl -s http://localhost:8183/api/info
```

## /api/graph {#api-graph}

`GET /api/graph` returns the vertices of the graph, up to the vertex limit, and the edges
between them, up to 20,000:

```json
{"vertices": [...], "edges": [...], "truncated": false, "edgesCut": false}
```

`truncated` is `true` when the graph has more vertices than the limit. `edgesCut` is
`true` when there are more edges than fit.

The viewer reads the graph once for every browser that asks. While someone has asked in
the last minute, it reads the graph 3 seconds after the last read, or later when reads are
slow. A write through the viewer starts a read at once.

### Views {#views}

| Parameter | Means |
|---|---|
| `view` | The name of a view from `/api/info`, `*` for the first one, or an `id` from `POST /api/view`. Without it, the answer is the whole graph. |
| `range` | One of the view's `ranges`, such as `7d`. Without it, the first one. |

For a view with a time that did not fit the vertex limit, `since` says how far back the
answer goes. An unknown view gets `404`. A range that the view does not have gets `400`.

`POST /api/view` takes one view as in the [views file](views.md), and answers
`{"id": "own:..."}`. The viewer may forget it once nobody has asked for it for a minute.
Then the `id` gets `404`, and the client sends the view again.

`POST /api/subgraph` takes `view` and `range` too. The vertices of the view come first,
and `inView` says how many they are.

### Held requests

The answer has an `ETag`. A client can send it back to wait for the next change:

```http
GET /api/graph?wait=25
If-None-Match: "3f1c..."
```

| Request | Answer |
|---|---|
| No `If-None-Match` | `200` with a reading that is less than 3 seconds old, or a new one |
| `If-None-Match`, no `wait` | As above, or `304` if the graph still has that `ETag` |
| `If-None-Match` and `wait=N` | Waits until the graph differs from that `ETag`, then `200`. After `N` seconds without a change, `304`. |

- `N` is a whole number of seconds. A value above 30 counts as 30. A negative or
  other value gets `400`.
- The viewer's UI asks with `wait=25`.
- The `ETag` is weak-compared, so a proxy may mark it `W/`.
- When the viewer shuts down, it answers held requests at once.

## Request limits

| Request | Limit |
|---|---|
| JSON body of a `POST`, and a schema file for `/api/schema/read` | 4 MiB |
| GraphSON file for `/api/import` | 256 MiB |

A JSON body with an unknown field gets `400`. Other limits are in
[Limits and timings](limits.md).

## Errors

A request that fails gets a status code and a JSON body:

```json
{"error": "this viewer is read-only"}
```

Two answers have more fields:

| Status | Body |
|---|---|
| `409` from `/api/update` | `error`, `keys`: the properties that changed, `current`: the element as it is now |
| `422` from `/api/export` | `error`, `left`: the `label.key` names that hold values the file has no form for, `count`: how many values |

| Status | When |
|---|---|
| `400` | The viewer cannot read the request: bad JSON, an unknown field, a body over the limit, a missing id or label, a search with nothing to search for, a bad GraphSON or schema file, bad test-data options. |
| `403` | Not allowed: an unknown host name, a read-only viewer, a console that is off, a hidden export, a refusal by the `Policy`, or a write from another site. |
| `404` | The element is gone, or the viewer has no such path. |
| `405` | The endpoint takes another method, which the header `Allow` names. |
| `409` | Someone else changed the properties since the editor read them. The UI offers to overwrite. |
| `422` | The Gremlin server refused the query. Also an import with ids that are in use, and an export of values that the file has no form for. |
| `500` | An answer could not be encoded. This is a bug. |
| `503` | The Gremlin server cannot be reached, or the viewer shuts down. Also a collision with another write at the same moment, with the header `Retry-After: 1`. |
| `504` | The Gremlin server did not answer in time. A change that was under way may still be made. |

The `404` of a path outside `/api/` has a plain text body, not JSON.

## Cross-origin protection

The viewer refuses writes that a web page on another site sends through a visitor's
browser. It uses `http.CrossOriginProtection` of Go:

1. `GET`, `HEAD` and `OPTIONS` requests always pass.
2. A request with the header `Sec-Fetch-Site: same-origin` or `none` passes.
3. A request with another value of `Sec-Fetch-Site` gets `403`.
4. A request without `Sec-Fetch-Site` passes if its `Origin` header names the same host
   as its `Host` header, or if it has no `Origin` header.

So `curl` and other scripts, which send neither header, can call the API.

## Host names

The program refuses a request whose `Host` header names an unknown host, with `403`.
IP addresses, names without a dot such as `localhost`, names that end in `.localhost`,
and the names in `-allow-host` pass. The rules are in
[Command line and environment](options.md). The Go package accepts every host name.

## Headers of every answer

Every answer to a request with an accepted host name has these headers:

| Header | Value |
|---|---|
| `Content-Security-Policy` | `default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'` |
| `X-Content-Type-Options` | `nosniff` |
| `Referrer-Policy` | `no-referrer` |
| `Cache-Control` | `no-cache` |

- With `-frame-ancestors` or `FrameAncestors`, the sources take the place of `'none'` in
  `frame-ancestors`.
- Files of the UI under `assets/` have a hash of their content in their names. They get
  `Cache-Control: public, max-age=31536000, immutable` instead.
- Files of the UI have an `ETag`. They are sent gzipped to a client that accepts gzip,
  when that makes them at least 10% smaller.

## Related

- [Go package viewer](go-viewer.md)
- [Command line and environment](options.md)
- [File formats](files.md)
- [Limits and timings](limits.md)
- [Count the viewer's errors](../how-to/embed-errors.md)
- [Run Gremlin in the console](../how-to/console.md)
- [Security without a login](../explanation/security.md)
- [How the viewer stays live](../explanation/live.md)
