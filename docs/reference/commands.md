---
description: The terminal commands schema, find, show, check, query and changes, their flags, output and exit codes.
---

# Terminal commands

The commands that answer a question about a graph in the terminal, for people, scripts and
coding agents. They connect to the database themselves. The viewer does not have to run.

| Command | Gives |
|---|---|
| [`schema`](#schema) | The labels, their properties and types, and how they connect |
| [`find`](#find) | The vertices and edges that match |
| [`show`](#show) | One vertex, and what it is connected to |
| [`check`](#check) | What is often a mistake in the data, with the ids |
| [`query`](#query) | The results of a Gremlin traversal |
| [`changes`](#changes) | What a program changes in the graph |

Flags can stand before the command, after it, and between the other words.
`graph-traverser query -h` explains one command.

These commands are not tested on Amazon Neptune. `query` needs a Gremlin Server that runs
scripts, so do not expect it to work there.

## Flags of all commands

| Flag | Default | Meaning |
|---|---|---|
| `-json` | off | Print the answer as JSON, on one line |
| `-max` | see each command | The most results, neighbours or ids to print |
| `-read-only` | off | Refuse `-write`. The variable `GRAPH_TRAVERSER_READ_ONLY` does the same. |
| `-url`, `-source`, `-username`, `-query-timeout`, `-skip-tls-verify` | as for the viewer | Where the graph is. Each has its environment variable. See [Command line and environment](options.md). |

JSON output writes a value as plain JSON, without its Gremlin type. A date is text.

## schema

```text
$ graph-traverser schema
Vertices
  order (830): freight bigdecimal, name string, shippedDate date on 809 of 830
  customer (91): city string, name string
Edges
  placed (830)
Connections
  customer -placed-> order (830)
```

| Part | Means |
|---|---|
| `(830)` | How many there are |
| `on 809 of 830` | The property is not on all of them |
| <code>string&#124;int (mixed: …)</code> | The property has more than one type |
| `[]` | A vertex has several values of the property |
| `(UUIDs)` | Text that holds UUIDs |

`-max` is how many elements of each label it looks at for the properties: 2,000 by default.
Counts are always of the whole graph.

## find

`graph-traverser find label:order shipCity:Berlin "freight:>100"` lists what matches every
argument, vertices and edges.

| Argument | Matches when |
|---|---|
| `word` | the label, the id, or the name or value of a property contains it |
| `"two words"` | one of those contains exactly this text |
| `key:value` | the property contains the value |
| `key:=value` | the property is the value |
| `key:>value`, `key:<value` | the property is a larger or smaller number, or a later or earlier date |

`label` and `id` are keys too. Upper and lower case of a value do not matter. Quote `>` and
`<`, which a shell takes for itself. When more than three match, long lines are cut, unless
you name the properties with `-keys`.

| Flag | Default | Meaning |
|---|---|---|
| `-keys` | all | Print only these properties, as `name,freight` |
| `-max` | 20 | The most vertices, and the most edges |

## show

`graph-traverser show 1037` prints a vertex with all its properties, then the vertices at
the other end of its edges, by kind of edge. It lists 12 of each kind, and counts all that
it read. `-max` is how many neighbours it reads: 200 by default.

It takes the id as text, and tries it as a number, a UUID and text.

## check

`graph-traverser check` reads the whole graph, up to 100,000 elements, and prints a line for
each thing that is often a mistake:

- a property with more than one type
- text that starts or ends with a space
- edges that go from A to B, when more edges of that label go from B to A
- labels, and properties of one label, that differ only in upper and lower case, `_`, `-`
  or spaces
- a property that at most one in a hundred of a label lacks

```text
! product.unitPrice has more than one type (bigdecimal on 76, string on 1). It is string on 461
! 830 placed go from customer to order, but the other way on 16425
```

At the end of each line are the ids. `-max` is how many ids to print on a line: 10 by
default. The exit code is 0, also when it finds something.

## query

`graph-traverser query "g.V().hasLabel('order').count()"` prints each result on a line, as
JSON. `-max` is the most results to print: 50 by default.

- It takes one traversal that starts with `g`. Closures, variables and Groovy are refused.
- It may only read. The database refuses a step that writes, and the command refuses `io()`,
  `call()`, `tx()` and `withoutStrategies()`, also in a text between quotes.
- `-write` allows changes. There is no undo.
- A map with two keys that would read the same, such as `1` and `"1"`, is a list of pairs.

A traversal with a wrong name is no error in Gremlin: it gives nothing. When a query gives
nothing, or a count of 0, the command looks for the reason and prints it after a `!`:

| Hint | When |
|---|---|
| `order has no property "frieght". Did you mean "freight"?` | The graph does not have a label, property or edge label |
| `unitsInStock is a number (int on 77), and "10" is text` | A number is compared with text |
| `no name is exactly "Ada", but customer 7 has "Ada "` | A value differs only in case or spaces |

## changes

`graph-traverser changes -- go test ./store` reads the graph, runs the command after `--`,
reads the graph again, and prints the difference.

| Sign | Means |
|---|---|
| `+` | added |
| `~` | changed, with the old and the new value |
| `-` | removed. Edges that went with a vertex are counted on its line. |
| `!` | something that does not fit the rest of the graph: a new label or property, another type, an edge the other way round, or a property that all others have and this one lacks |

- It lists every change in that time, also those of other programs.
- `!` compares with what most of the graph has. A few mistakes from before do not hide a new
  one.
- It sees the state before and after. What was added and removed in between does not show.
- It exits with the exit code of the command.
- It refuses a graph of more than 100,000 elements.
- With `-json`, the output of the command goes to the standard error, so that the standard
  output is only the JSON.

| Flag | Default | Meaning |
|---|---|---|
| `-max` | 100 | The most changes to print |
| `-save file` | | Without a command: save the graph as it is now |
| `-since file` | | Without a command: compare the graph with a saved one |

The saved file holds all data of the graph. Only you can read it.

## Exit codes

| Code | When |
|---|---|
| 0 | It worked, also when nothing was found |
| 1 | An error, which it prints to the standard error |
| the code of your program | `changes` with a command |
