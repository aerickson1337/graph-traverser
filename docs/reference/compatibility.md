# Compatibility

The graph databases, Java types, browsers and platforms that the viewer works with, what
is tested, and what is not.

## Graph databases

| Database | State |
|---|---|
| Apache TinkerPop Gremlin Server 3.7.4, with TinkerGraph | Tested |
| Apache TinkerPop Gremlin Server 3.7.4, with TinkerTransactionGraph | Tested |
| Other versions of TinkerPop 3.7 | Made for them, not tested |
| Other TinkerPop versions | Not tested |
| JanusGraph | Not tested |
| Amazon Neptune | Experimental. An example exists, and has not run against a real cluster. |

The viewer uses the Gremlin driver for Go of TinkerPop 3.7 and standard traversals. It
needs:

- a WebSocket endpoint, `ws://` or `wss://`
- the GraphBinary serializer on the server, which the driver uses. Gremlin Server offers
  it by default.
- for the console, a server that runs Groovy scripts. See [The console](#the-console).

### Transactions

The viewer checks once on each connection whether the graph supports transactions: it
opens a transaction, counts one vertex, and commits. It keeps the answer until the
connection breaks. `/api/info` reports it in `transactions`.

| | With transactions | Without transactions |
|---|---|---|
| **Import** | The whole file is written in one transaction. | A failed import that only adds is undone: the viewer deletes the vertices that it added. |
| Edit of properties | One traversal, which the graph commits or refuses as a whole | One traversal. Another write can still come between its test and its write. |

On a plain TinkerGraph, many people who write at once can leave an edge that only one of
its two vertices knows about. TinkerTransactionGraph does not have this problem. When two
writes collide, the viewer refuses one with the message "someone else changed the graph
at the same moment. Try again".

### Labels

A label cannot be changed once an element exists. That is how TinkerPop works. To give a
vertex another label, use **Duplicate** with another label, then delete the old vertex.
See [Change a vertex's label](../how-to/relabel.md).

### Amazon Neptune

The example `examples/neptune` connects to Neptune with IAM authentication. For Neptune:

- Neptune has no `list` cardinality. Give a vertex one value under each key. The editor
  still writes `list` cardinality when a vertex has two rows with the same name.
- Neptune runs no Groovy. Use `ConsoleTraversals` or `ConsoleOff` for the console, and
  see [The console](#the-console).

The steps are in [Connect to Amazon Neptune](../how-to/neptune.md).

### The console

Both console modes send a script to the server:

| Mode | What the server runs |
|---|---|
| `groovy` | The query, as a Groovy script. It can run any code on the server. |
| `traversals` | A short Groovy script that gives the query to TinkerPop's parser of the Gremlin language. That parser knows no other code. |

So both modes need a server with the Groovy script engine, as Gremlin Server has by
default. On a server without it, the console fails. This is not tested.

## Java types

The viewer reads and writes the types in [Property types](types.md). Some Java types
cannot be read from outside the JVM, or by the Go driver:

| Java type | Example |
|---|---|
| `java.time.Instant` | `Instant.ofEpochMilli(5)` |
| `java.time.LocalDate` | `LocalDate.of(2026, 1, 2)` |
| `java.lang.Character` | `'c' as char` |
| Java enums | `TimeUnit.DAYS` |
| Java arrays | `[1, 2] as int[]` |

These are the types in the tests. Other types that the server cannot send, or the driver
cannot read, such as classes of your own application, take the same path.

### How they appear

One such value makes a whole query fail. When that happens, the viewer looks for the
property keys that hold such values, and from then on reads those keys as text. It
forgets the keys after 5 minutes, and looks again when a query fails.

| Where | What happens |
|---|---|
| Right pane | The value has the type `other`, and shows the text that the server gives. The row cannot be edited. |
| Same key, other elements | A `string`, number, `bool`, `date` or `uuid` under that key still reads with its type. A `list`, `set`, `map` or `NaN` under that key shows as `other` text too. |
| Save | An edit of the element leaves the value as it is. |
| **Duplicate**, **Create it again…** | The value is not copied. A message names the keys. |
| **Export** | The viewer asks first, and offers **Export without them**. |
| **Import** with **Delete the current graph first** | Refused, because the viewer could not put the old graph back. |
| Meta-properties | Read the same way. |

### Other types to know

| Java type | In the viewer |
|---|---|
| `java.time.Duration` | Read, and shown as `other` text such as `PT1H30M`. It cannot be edited or exported. |
| `java.sql.Timestamp` | Read as `date`. An edit of that property writes a `java.util.Date`. |
| `java.lang.Byte` | Read as `byte`, from -128 to 127. |

## Browsers

| | |
|---|---|
| Browsers | A current browser. The UI is built for ECMAScript 2024. The tests run in Google Chrome. Other browsers are not tested. |
| Clipboard | Browsers offer their clipboard API only on `https` and `localhost`. On a plain `http` address, such as one on a LAN, the viewer falls back to an older way to copy. If the browser refuses that too, a message says "The browser did not allow copying". |
| Narrow windows | At 900 pixels wide or less, the left pane hides, and the right pane moves under the canvas. |
| Touch | A double tap works as a double-click. The connect handle is larger. See [Keyboard and mouse](keyboard.md). |
| Reduced motion | When the system asks for reduced motion, the canvas moves without animation. |
| Theme | The first visit follows the colour scheme of the system. **◐** switches between light and dark. |

## Platforms

| What | Platforms |
|---|---|
| Release binaries | Linux, macOS and Windows, each on `amd64` and `arm64`. Each binary has the UI inside, and needs no other file. |
| Docker image `ghcr.io/aerickson1337/graph-traverser` | `linux/amd64` and `linux/arm64` |
| Go package `viewer` | Go 1.26 or later |

## Related

- [Property types](types.md)
- [Gremlin types in a browser](../explanation/types.md)
- [Connect to your Gremlin server](../how-to/connect.md)
- [Connect to Amazon Neptune](../how-to/neptune.md)
- [Change a vertex's label](../how-to/relabel.md)
- [Command line and environment](options.md)
