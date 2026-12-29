# Command line and environment

The ways to start the `graph-traverser` program, each flag with its environment variable
and default, and the defaults of the Docker image. For the Go package, see
[Go package viewer](go-viewer.md).

## Usage

```text
graph-traverser [flags]                  connect to a Gremlin server
graph-traverser [flags] -- command ...   also start the server, and stop with it
graph-traverser healthcheck              exit 0 if a local viewer answers
graph-traverser licenses                 the licenses of the code built into it
graph-traverser schema                   answer a question in the terminal
graph-traverser -version                 print the version
```

`graph-traverser -h` prints this usage and every flag. `schema`, `find`, `show`, `check`,
`query` and `changes` are on their own page: [Terminal commands](commands.md).

Flags come before `healthcheck`, `licenses` and `--`. Any other word after the flags is
an error: `unexpected argument "x" (put -- before a command to run)`.

## Flags

Each flag has an environment variable: `GRAPH_TRAVERSER_`, then the name of the flag in
capitals, with `_` for `-`.

| Flag | Environment variable | Default | Meaning |
|---|---|---|---|
| `-url` | `GRAPH_TRAVERSER_URL` | `ws://localhost:8182/gremlin` | The Gremlin endpoint. See [The URL](#the-url). |
| `-listen` | `GRAPH_TRAVERSER_LISTEN` | `127.0.0.1:8183` | The address and port to serve the viewer on. The Docker image sets `0.0.0.0:8183`. |
| `-source` | `GRAPH_TRAVERSER_SOURCE` | `g` | The name of the traversal source on the server. |
| `-username` | `GRAPH_TRAVERSER_USERNAME` | none | The user for the Gremlin server, if it asks for a login. The viewer logs in with SASL PLAIN, with the password from `GRAPH_TRAVERSER_PASSWORD`. |
| `-skip-tls-verify` | `GRAPH_TRAVERSER_SKIP_TLS_VERIFY` | `false` | Accept any certificate on a `wss://` URL, such as a self-signed one. |
| `-query-timeout` | `GRAPH_TRAVERSER_QUERY_TIMEOUT` | `30s` | The longest a query may run. The viewer waits 5 seconds more, then gives up. The console also sends it to the server as the timeout of its script. |
| `-read-only` | `GRAPH_TRAVERSER_READ_ONLY` | `false` | Refuse every change to the graph. It also sets the console to `off`, since a script can change anything. |
| `-console` | `GRAPH_TRAVERSER_CONSOLE` | `groovy` | What the console runs: `groovy` for any script, `traversals` for Gremlin traversals and no other code, `off` for no console. |
| `-limit` | `GRAPH_TRAVERSER_LIMIT` | `2000` | The most vertices to load at once. At least 1. Above it, the viewer loads part of the graph, and the schema looks at this many elements of each label. |
| `-views` | `GRAPH_TRAVERSER_VIEWS` | none: the whole graph | A JSON file with the views to choose from. A page opens with the first. See [Views](views.md). |
| `-caption` | `GRAPH_TRAVERSER_CAPTION` | the label | What to write under each vertex. See [Captions](#captions). |
| `-allow-host` | `GRAPH_TRAVERSER_ALLOW_HOST` | none | Domain names that the viewer may be reached under, separated by commas. See [Host names](#host-names). |
| `-frame-ancestors` | `GRAPH_TRAVERSER_FRAME_ANCESTORS` | none | Pages that may show the viewer in a frame, separated by spaces. See [Frames](#frames). |
| `-hide` | `GRAPH_TRAVERSER_HIDE` | none | Parts of the page to leave out, separated by commas. See [Hidden parts](#hidden-parts). |
| `-theme` | `GRAPH_TRAVERSER_THEME` | the viewer's own | A JSON file with the colors of the page and of labels. See [Give it the colors of your site](../how-to/colors.md). |
| `-title` | `GRAPH_TRAVERSER_TITLE` | none | A name for the start of the top bar and the browser tab. See [Add your name and logo](../how-to/colors.md#name). |
| `-logo` | `GRAPH_TRAVERSER_LOGO` | none | An image file to show before `-title`: SVG, PNG, JPEG, WebP or GIF, of at most 100 KB. |
| `-version` | none | | Print the version and exit. A binary from `go install` prints the release, and one from `go build` in a clone a version that names the commit. |

One variable has no flag:

| Environment variable | Meaning |
|---|---|
| `GRAPH_TRAVERSER_PASSWORD` | The password for `-username`. It has no flag because other users of the computer can see the flags of a program. |

### Values

- A value on the command line wins over the environment. The viewer reads the variables
  first, then the flags.
- An empty variable counts as not set.
- A variable with a wrong value stops the program with an error that names the variable.
- A boolean is `true` or `false`, also `1`, `0`, `t`, `f`, `TRUE` and `FALSE`. On the
  command line, `-read-only` alone is `true`. Turn a boolean off with `-read-only=false`.
- A duration is a number with a unit: `45s`, `2m`, `1m30s`.

## The URL

The viewer completes the value of `-url`:

| Rule | You give | The viewer uses |
|---|---|---|
| No value | | `ws://localhost:8182/gremlin` |
| No value, with `--` | | `ws://` and the host name of the computer or container, then `:8182/gremlin` |
| No scheme: `ws://` is added | `db:8182` | `ws://db:8182/gremlin` |
| No scheme and no port: port 8182 is added too | `db` | `ws://db:8182/gremlin` |
| `http` becomes `ws`, and `https` becomes `wss` | `https://db:8182/` | `wss://db:8182/gremlin` |
| An empty path, or `/`, becomes `/gremlin` | `ws://db:8182` | `ws://db:8182/gremlin` |
| Another path stays | `wss://db:8182/other/path` | `wss://db:8182/other/path` |
| Another scheme is an error | `ftp://db` | The program stops: `-url must start with ws:// or wss://, not ftp://` |

A URL with a scheme and without a port uses the port of its scheme: 80 for `ws://`, and 443
for `wss://`.

The log and `/api/info` show the URL without a user, a password or a query.

## Captions

`-caption` says what to write under each vertex, as a list separated by commas. Each user
can still choose a caption for each label in the left pane.

| Part | Means | Example |
|---|---|---|
| `key` | Use the value of this property. The viewer tries the keys in order, and takes the first one that the vertex has with a value that is not empty. | `name,code` |
| `label=key` | For vertices of this label, use this key alone. | `airport=code` |
| `(id)` | Use the id. An id of more than 12 characters shows its first 8 and `…`. | `(id)` |
| `(label)` | Use the label. | `person=(label)` |

- Keys and `label=key` parts can be mixed: `airport=code,name` writes the code under
  airports, and the name under the other vertices.
- A vertex without any of its keys shows its label. A vertex of a `label=key` label
  without that key shows its label too.
- A value of more than 28 characters shows its first 27 and `…`.
- `label=` or `=key` is an error: `-caption: "airport=": give label=key`.

The order of precedence for a vertex is:

1. The caption that the user chose for its label in the left pane.
2. The `label=key` part for its label.
3. The keys, in order.
4. The label.

## Hidden parts

`-hide` leaves parts out of the page, such as `-hide export,history`:

| Part | Is |
|---|---|
| `table` | The **Table** tab |
| `schema` | The **Schema** tab |
| `history` | The **History** panel |
| `export` | The **Export** button. `/api/export` then answers `403`. |
| `address` | The address of the database in the top bar, in `/api/info`, and in errors |

By default the program shows them all. A name that is not in the table is an error:
`-hide: there is no part "exports"`.

What cannot be used needs no option. A read-only viewer has no **Import**, no **Console**
and no **Views** tab, and its right pane opens only when something is selected.

`-hide` makes the page simpler. It is not access control: whoever reaches the viewer can
still read the whole graph through the [HTTP API](http-api.md).

## Host names

The viewer refuses requests that name a host it does not know, with `403`. This protects
against DNS rebinding: a website that points a name of its own at your viewer, to read the
graph through the browser of a visitor.

These host names always work:

- an IP address, IPv4 or IPv6
- a name without a dot, such as `localhost` or the name of a Docker service
- a name that ends in `.localhost`

Any other name must be in `-allow-host`, such as `-allow-host graph.example.lan`. Upper
and lower case do not matter, and a dot at the end is ignored.

`-allow-host '*'` accepts every name. Use it only behind a proxy that checks the name
itself. The [Go package](go-viewer.md) always accepts every name.

## Frames

By default, no page may show the viewer in a frame. `-frame-ancestors` lists the pages
that may, as sources of a Content Security Policy:

| Value | Means |
|---|---|
| `'self'` | Pages of the same origin as the viewer. |
| `https://admin.example.com` | Pages of that origin. |
| `'self' https://admin.example.com` | Both. |

Each source must be one word. A source with a space, a tab, a line break, `;`, `,` or a
quote is an error. `'self'` is the only value with quotes. To allow no page, leave the
flag out.

The value goes into the `frame-ancestors` part of the `Content-Security-Policy` header.
See [HTTP API](http-api.md).

## A command after --

Everything after `--` is a command and its arguments. The viewer starts the command next
to itself, with the same input and output, and stops with it. This lets one container
run both the viewer and a Gremlin Server.

- If `-url` is not set, the viewer connects to `ws://` and the host name of the
  computer, port 8182. In a container, that is the host name of the container. The
  official Gremlin Server image binds to the address that this name stands for.
- When the viewer gets `SIGINT` or `SIGTERM`, it sends `SIGTERM` to the command. It waits
  for the command to end, and kills it after 20 seconds. Then the viewer stops, and exits
  with 0.
- When the command ends by itself, the viewer stops too. It exits with the exit code of
  the command.
- If the command cannot start, the viewer stops with an error.

```dockerfile
COPY --from=ghcr.io/aerickson1337/graph-traverser /graph-traverser /usr/local/bin/graph-traverser
ENTRYPOINT ["graph-traverser", "--", "/docker-entrypoint.sh"]
CMD ["conf/gremlin-server.yaml"]
```

The repository has a whole example in `examples/all-in-one/Dockerfile`.

## healthcheck

`graph-traverser healthcheck` asks `/healthz` at the address of `-listen` or
`GRAPH_TRAVERSER_LISTEN`, so give it the same one as the viewer. For a viewer that listens
on every address, such as `0.0.0.0:8183`, it asks `127.0.0.1`. It exits with 0 if the viewer answers `200` within
3 seconds, and with 1 otherwise.

`/healthz` says that the viewer runs. It does not check the database.

## licenses

`graph-traverser licenses` prints the license of graph-traverser, then those of the Go
modules and of the browser libraries and fonts built into it. They must come with every
copy of the program or the image.

## The Docker image

The image is `ghcr.io/aerickson1337/graph-traverser`, for `linux/amd64` and
`linux/arm64`.

| Setting | Value |
|---|---|
| Base | `scratch`: the program, and a list of CA certificates in `/etc/ssl/certs` for `wss://` |
| Program | `/graph-traverser`, the entrypoint. Arguments after the image name are flags. |
| `GRAPH_TRAVERSER_LISTEN` | `0.0.0.0:8183`. Inside a container, `127.0.0.1` cannot be reached from outside. |
| Port | `8183` |
| User | `65532:65532` |
| Health check | `/graph-traverser healthcheck`, every 10 seconds, with a timeout of 4 seconds |

The viewer has no login. Publish its port to `127.0.0.1` on the host, as in
`-p 127.0.0.1:8183:8183`, unless everyone on the network may edit the graph.

The Compose files of the repository read `GRAPH_TRAVERSER_BIND`, the host address to
publish the port on, with `127.0.0.1` as default. The program itself does not read it.

## Log

The program logs to standard error. At the start it logs `graph-traverser is ready`, with
the address to open, the Gremlin URL and whether it is read-only. When the Gremlin server
cannot be reached, it logs a warning.

## Exit codes

| Code | When |
|---|---|
| 0 | The program stopped after `SIGINT` or `SIGTERM`. `-version`, `-h`, `licenses` or a passed `healthcheck` also exit with 0. |
| 1 | A flag or a variable is wrong, the address cannot be served, `healthcheck` failed, or the program failed. Also when the command after `--` could not start, or was ended by a signal. |
| The code of the command | The command after `--` ended by itself. |

## Related

- [Install graph-traverser](../how-to/install.md)
- [Connect to your Gremlin server](../how-to/connect.md)
- [Run it with Docker](../how-to/docker.md)
- [Share it on your network](../how-to/share-lan.md)
- [Show it inside another page](../how-to/frame.md)
- [Security without a login](../explanation/security.md)
- [Limits and timings](limits.md)
