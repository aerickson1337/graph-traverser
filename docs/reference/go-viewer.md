# Go package viewer

The Go API of package `viewer`, which serves the whole viewer, UI and API, as an
`http.Handler` from your own program. For a first program with it, see
[Put the viewer inside your Go service](../tutorials/embed-in-go.md).

```go
import "github.com/aerickson1337/graph-traverser/viewer"
```

The package needs Go 1.27 or later.

!!! warning "The API may change before 1.0"
    The version of graph-traverser is below 1.0. The API of this package may still
    change in a minor version.

## Summary

```go
func New(o Options) (*Viewer, error)

func (v *Viewer) ServeHTTP(w http.ResponseWriter, r *http.Request)
func (v *Viewer) Shutdown(ctx context.Context) error
func (v *Viewer) Close() error

type Options struct { ... }
type View struct { ... }
type Console string
type Policy interface { Allow(r *http.Request, a Action) bool }
type PolicyFunc func(r *http.Request, a Action) bool
type Action string
type Part string
type Theme struct { Light, Dark Colors; Labels map[string]string }
type Colors struct { Background, Panel, Text, Accent string }
```

## Options

`Options` configures a viewer. Only `URL` is required. The zero value of every other
field is the careful choice: no console, and every change allowed unless `ReadOnly` or
`Policy` says otherwise.

| Field | Type | Default | Meaning |
|---|---|---|---|
| `URL` | `string` | required | The Gremlin endpoint, such as `wss://db.example.com:8182/gremlin`. The package uses it as it is: unlike the program, it adds no scheme or path. |
| `TraversalSource` | `string` | `"g"` | The traversal source on the server. |
| `Username`, `Password` | `string` | none | A login with SASL PLAIN, when the server asks for one. |
| `Header` | `func() http.Header` | none | The HTTP headers of the handshake of each new connection. The viewer calls it once for each connection, so it can sign each one, as the IAM authentication of Neptune needs. |
| `TLS` | `*tls.Config` | the Go default | The TLS configuration of `wss://` connections. |
| `Timeout` | `time.Duration` | `30 * time.Second` | The longest a request to the database may take. The viewer waits 5 seconds more, then gives up. |
| `ReadOnly` | `bool` | `false` | Refuse every change to the graph, for every user. |
| `Console` | `Console` | `ConsoleOff` | What the Gremlin console may run. |
| `Policy` | `Policy` | none: all is allowed within `ReadOnly` and `Console` | Decides for each request what the user may do. |
| `Limit` | `int` | `2000` | The most vertices loaded at once, as the program's `-limit`. |
| `Views` | `[]View` | the whole graph | The views to choose from. A page opens with the first. See [Views](#views). |
| `Caption` | `string` | the label | What to write under vertices, in the syntax of the program's `-caption`, such as `"name,code"` or `"airport=code,name"`. See [Command line and environment](options.md). |
| `Logger` | `*slog.Logger` | `slog.Default()` | Gets what goes wrong, such as a database that cannot be reached. |
| `FrameAncestors` | `[]string` | none | Pages that may show the viewer in a frame, as Content Security Policy sources, one in each item: `"'self'"` or `"https://admin.example.com"`. |
| `Show`, `Hide` | `[]Part` | none | Parts of the page to show or hide, other than the usual ones. See [Parts of the page](#parts). |
| `Theme` | `Theme` | the viewer's own | The colors of the page and of labels. With only `Light` or only `Dark`, the viewer is always that. See [Give it the colors of your site](../how-to/colors.md). |
| `Title` | `string` | none | A name for the start of the top bar and the browser tab. See [Add your name and logo](../how-to/colors.md#name). |
| `Logo` | `[]byte` | none | An image to show before `Title`: SVG, PNG, JPEG, WebP or GIF, of at most 100 KB. |

A dashboard on another site that frames the viewer also needs your login cookie to be
`SameSite=None` and `Secure`. Else the browser leaves the cookie out of requests from the
frame.

## Views

`View` has the fields of the program's [views file](views.md): `Name`, `About`, `Whole`,
`Start`, `Time`, `Ranges` and `Edges`.

```go
v, err := viewer.New(viewer.Options{
	URL: "ws://localhost:8182/gremlin",
	Views: []viewer.View{
		{
			Name: "Recent orders", Start: []string{"g.V().hasLabel('order')"},
			Time: "createdAt", Ranges: []string{"1d", "7d", "30d"}, Edges: "both()",
		},
		{Name: "Everything", Whole: true},
	},
})
```

- Every user gets the same views. A `Policy` cannot hide one.
- A view does not limit what a user can read. See
  [Views are not access control](views.md#not-access-control).
- Users who may use the console can save views of their own in their browser.

## Console

```go
type Console string

const (
	ConsoleOff        Console = "off"        // no console
	ConsoleTraversals Console = "traversals" // Gremlin traversals, and no other code
	ConsoleScripts    Console = "groovy"     // any script that the server runs
)
```

`ConsoleScripts` runs any code on the Gremlin server. The program's default is
`groovy`, but the package's default is `ConsoleOff`.

## Parts of the page {#parts}

```go
type Part string

const (
	PartTable   Part = "table"   // the Table tab
	PartSchema  Part = "schema"  // the Schema tab
	PartHistory Part = "history" // the panel of what changed
	PartExport  Part = "export"  // the download of the whole graph, which is then refused too
	PartAddress Part = "address" // the address of the database, also in errors
)
```

Most programs need neither `Show` nor `Hide`. These are the defaults:

| Part | In your program | In the program `graph-traverser` |
|---|---|---|
| Table, Schema, History | shown | shown |
| Export | shown to users who may `Edit` | shown |
| The address of the database | hidden | shown |

The users of your program are often not the people who run the database. They have no use
for its address, and the whole graph as one file is more than a reader needs. To show both
to everyone, and leave out a tab:

```go
Show: []viewer.Part{viewer.PartExport, viewer.PartAddress},
Hide: []viewer.Part{viewer.PartSchema},
```

- What a user cannot use is never shown, and has no part: **Import**, the **Console**, the
  **Views** tab without a console, and forms to edit.
- A hidden export answers `403`. A hidden address is left out of `/api/info` and of errors.
  `Logger` still gets it.
- To hide the other parts only makes the page simpler. Their data can still be read.

## Policy and actions

```go
type Policy interface {
	Allow(r *http.Request, a Action) bool
}

type PolicyFunc func(r *http.Request, a Action) bool

type Action string

const (
	Edit       Action = "edit"     // create, change and delete vertices, edges and properties
	Import     Action = "import"   // add the elements of a GraphSON file
	Generate   Action = "generate" // add made-up test data
	UseConsole Action = "console"  // run what the console allows
)
```

A `Policy` decides, for each request, whether its user may take an action. The rules:

1. A read is not an action. Whoever reaches the viewer can read the whole graph. No
   policy can hide labels or properties from some users.
2. A policy can only take away. It cannot allow what `ReadOnly` or `Console` refuses.
3. Every action needs `Edit`. For `Import`, `Generate` and `UseConsole`, the viewer asks
   about `Edit` first, then about the action. Both must be `true`.
4. The viewer asks the policy for each request that needs an action, and for each
   request of `/api/info`, which tells the UI what to show.

The UI shows each user only the controls of what they may do. A request for a refused
action gets `403`.

| Action | Guards |
|---|---|
| `Edit` | New vertices and edges, edits of properties, deletes |
| `Import` | **Import** of a GraphSON file |
| `Generate` | **Generate test data…** |
| `UseConsole` | The **Console** |

```go
Policy: viewer.PolicyFunc(func(r *http.Request, a viewer.Action) bool {
	return a == viewer.Edit && rbac.Has(r.Context(), "graph:edit")
}),
```

## New

```go
func New(o Options) (*Viewer, error)
```

`New` returns a viewer for the graph at `o.URL`.

- It does not connect. It connects at the first request, and again whenever the
  connection breaks. So it can start before the database is up.
- It returns an error only for a mistake in `Options`:

    | Mistake | Error |
    |---|---|
    | `URL` is empty | `viewer: Options.URL is empty` |
    | `Console` is not one of the constants | `viewer: Options.Console must be ConsoleOff, ConsoleTraversals or ConsoleScripts` |
    | `Limit` or `Timeout` is negative | `viewer: Options.Limit and Options.Timeout may not be negative` |
    | A source in `FrameAncestors` is empty, or has a space, a tab, a line break, `;`, `,` or a quote, other than `'self'` | `viewer: Options.FrameAncestors: frame ancestor ...` |
    | `Views` has a view without a name, or with a mistake that its text shows | `viewer: Options.Views: ...` |
    | `Show` or `Hide` has an unknown part, or both have the same one | `viewer: Options.Show and Options.Hide: ...` |
    | `Theme` has something that is not a color, or text that is hard to read | `viewer: Options.Theme: ...` |
    | `Logo` is not an image, is too large, or has no `Title` | `viewer: Options.Logo: ...` |
    | `Caption` has a part such as `airport=` | `viewer: Options.Caption: ...` |

Check the error at startup. The package has no sentinel errors to compare with.

## ServeHTTP

```go
func (v *Viewer) ServeHTTP(w http.ResponseWriter, r *http.Request)
```

The viewer serves:

| Path | What |
|---|---|
| `/` and the files under it | The UI |
| `/api/` | The API of the UI. See [HTTP API](http-api.md). |
| `/healthz` | `ok` with `200` |

The UI uses relative URLs only, so the viewer works under any path. Mount it with
`http.StripPrefix`:

```go
mux.Handle("/tools/graph/", http.StripPrefix("/tools/graph", requireLogin(v)))
```

After `Shutdown` or `Close` starts, every request gets `503` with
`{"error":"the graph viewer has shut down"}`.

### What differs from the program

- The viewer accepts every host name. The program refuses unknown ones against DNS
  rebinding. A login with cookies or headers stops a rebound page, since that page has
  neither. Without a login, check `r.Host` yourself, as `examples/neptune` does.
- The default of `Console` is `ConsoleOff`, not `groovy`.
- `URL` is used as it is.
- **Export** is for users who may edit, and the address of the database is hidden. See
  [Parts of the page](#parts).

## Shutdown

```go
func (v *Viewer) Shutdown(ctx context.Context) error
```

`Shutdown` ends the viewer gracefully:

1. It answers `503` to new requests.
2. It answers at once the requests that wait for a change in the graph.
3. It waits for the requests that are still answered, such as a large import.
4. If `ctx` ends first, it cancels those requests, waits for them to end, and returns
   `ctx.Err()`.
5. In both cases, it then closes the connection to the database. Nothing of the viewer
   runs after it returns.

Call it before the `Shutdown` of your `http.Server`, with the same `ctx`. Browsers hold a
request open to the viewer, which waits for the graph to change. Without this,
`srv.Shutdown` waits up to 30 seconds for those requests.

```go
ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
defer cancel()
_ = v.Shutdown(ctx) // answers held requests now, refuses new ones, waits for the rest
_ = srv.Shutdown(ctx)
```

- If all requests ended in time, `Shutdown` returns `nil`, also when `ctx` has ended
  since.
- A second call, or a call of `Close`, waits for the first call to finish.
- Do not call it from a request to the viewer: it would wait for itself.

## Close

```go
func (v *Viewer) Close() error
```

`Close` ends the viewer now. It does what `Shutdown` does, but cancels the requests that
are still answered, and does not wait for them. It always returns `nil`. The error is
there so that a viewer is an `io.Closer`.

Defer `Close` after `New`, for a program that fails before it calls `Shutdown`:

```go
v, err := viewer.New(opts)
if err != nil {
	return err
}
defer v.Close()
```

## Errors

Only `New` and `Shutdown` return errors to your code:

- `New` fails for a mistake in `Options`.
- `Shutdown` returns `ctx.Err()` if it had to cancel requests. Test it with
  `errors.Is(err, context.DeadlineExceeded)`.

What goes wrong while the viewer serves goes to the browser, as a status code and a JSON
body `{"error": "..."}`. The UI shows the message. A database that cannot be reached is
also logged to `Logger`, at the Warn level.

To count or alert on errors, wrap the viewer in middleware that records status codes:

| Status | When |
|---|---|
| `400` | The viewer cannot read the request. |
| `403` | Not allowed: `ReadOnly`, `Policy`, a console that is off, a hidden export, or a write from another site. |
| `404` | The element is gone. |
| `409` | Someone else changed the properties first. The UI offers to overwrite. |
| `422` | The Gremlin server refused the query, or did not answer in time. |
| `500` | An answer could not be encoded. This is a bug. |
| `503` | The Gremlin server cannot be reached, or the viewer shuts down. |

The whole table is in [HTTP API](http-api.md).

## Version

`/api/info` reports the version of graph-traverser in the field `version`. The viewer
reads it from the build information of your program:

| Build | `version` |
|---|---|
| graph-traverser is a module dependency | its version, such as `v0.1.0` |
| a `replace` directive to a local directory | `(devel)` |
| a build inside the graph-traverser repository | the version that Go records for the main module, such as `(devel)` |
| no build information | `unknown` |

## Examples

| Example | Shows |
|---|---|
| [examples/embed/main.go](https://github.com/aerickson1337/graph-traverser/blob/main/examples/embed/main.go) | The viewer under `/tools/graph/`, behind a stand-in login with three roles, with a graceful shutdown. The end-to-end tests drive it. |
| [examples/neptune/main.go](https://github.com/aerickson1337/graph-traverser/blob/main/examples/neptune/main.go) | Experimental. Amazon Neptune with IAM authentication: `Header` signs each connection with SigV4. It has a Go module of its own, so graph-traverser does not depend on the AWS SDK. It has not run against a real cluster. |

## Related

- [Put the viewer inside your Go service](../tutorials/embed-in-go.md)
- [Give each user their own permissions](../how-to/embed-permissions.md)
- [Shut the viewer down cleanly](../how-to/embed-shutdown.md)
- [Count the viewer's errors](../how-to/embed-errors.md)
- [Show it inside another page](../how-to/frame.md)
- [Connect to Amazon Neptune](../how-to/neptune.md)
- [HTTP API](http-api.md)
- [Security without a login](../explanation/security.md)
