# File formats

The files that the viewer writes and reads: the graph as GraphSON, the schema file, the
history file and the CSV file of the Table tab.

| File | Written by | Read by | Name |
|---|---|---|---|
| [Graph](#graph-graphson) | **Export** | **Import**, and TinkerPop's `g.io()` | `graph-YYYYMMDD-HHMMSS.json` |
| [Schema](#schema-file) | **Export schema** | **Generate test data…** | `schema-YYYYMMDD-HHMMSS.json` |
| [History](#history-file) | **Save as file** in the History panel | nothing in the viewer | `history-YYYYMMDD-HHMMSS.json` |
| [CSV](#csv) | **Export CSV** in the Table tab | nothing in the viewer | `{label}.csv` |

The time in the names of the graph and the schema files is the local time of the computer
that runs the viewer. The time in the name of the history file is UTC.

## Graph: GraphSON {#graph-graphson}

The graph file is a GraphSON 3.0 adjacency list, as TinkerPop's own `g.io()` writes it:
one JSON object on each line, for each vertex, with its edges. Its media type is
`application/x-ndjson`.

### One line

Each line is a vertex. Here is one line of TinkerPop's modern graph, on several lines to
read:

```json
{
  "id": {"@type": "g:Int64", "@value": 1},
  "label": "person",
  "outE": {
    "knows": [
      {"id": {"@type": "g:Int64", "@value": 8}, "inV": {"@type": "g:Int64", "@value": 4},
       "properties": {"weight": {"@type": "g:Double", "@value": 1}}}
    ]
  },
  "properties": {
    "age": [{"id": {"@type": "g:Int64", "@value": 2}, "value": {"@type": "g:Int32", "@value": 29}}],
    "name": [{"id": {"@type": "g:Int64", "@value": 0}, "value": "marko"}]
  }
}
```

| Field | Holds |
|---|---|
| `id` | The id of the vertex, as a typed value. |
| `label` | The label of the vertex. |
| `properties` | For each key, a list of values. Each one has the `id` of the vertex property, its `value`, and its meta-properties in `properties`, if it has any. |
| `outE` | For each edge label, the edges that leave the vertex. Each one has its `id`, the id of the vertex it goes to in `inV`, and its `properties`, if it has any. |
| `inE` | For each edge label, the edges that arrive at the vertex. Each one has its `id`, the id of the vertex it comes from in `outV`, and its `properties`, if it has any. |

A field without content is left out. Every edge is in the file twice: in `outE` of one
vertex and in `inE` of the other.

### Values

| Type | In the file | Example |
|---|---|---|
| `string` | a JSON string | `"marko"` |
| `bool` | `true` or `false` | `true` |
| `null` | `null` | `null` |
| `byte` | `gx:Byte` | `{"@type": "gx:Byte", "@value": -3}` |
| `short` | `gx:Int16` | `{"@type": "gx:Int16", "@value": 512}` |
| `int` | `g:Int32` | `{"@type": "g:Int32", "@value": 29}` |
| `long` | `g:Int64` | `{"@type": "g:Int64", "@value": 1}` |
| `float` | `g:Float` | `{"@type": "g:Float", "@value": 1.5}` |
| `double` | `g:Double` | `{"@type": "g:Double", "@value": 0.4}` |
| `bigint` | `gx:BigInteger`, with a JSON number | `{"@type": "gx:BigInteger", "@value": 123456789012345678901234567890}` |
| `bigdecimal` | `gx:BigDecimal`, with a JSON number that keeps the scale | `{"@type": "gx:BigDecimal", "@value": 29.50}` |
| `uuid` | `g:UUID` | `{"@type": "g:UUID", "@value": "123e4567-e89b-12d3-a456-426614174000"}` |
| `date` | `g:Date`, in milliseconds since 1970-01-01 UTC | `{"@type": "g:Date", "@value": 1769851800000}` |
| `bytes` | `gx:ByteBuffer`, in Base64 | `{"@type": "gx:ByteBuffer", "@value": "aGVsbG8="}` |
| `list` | `g:List` | `{"@type": "g:List", "@value": ["a", "b"]}` |
| `set` | `g:Set`, with the items in a fixed order | `{"@type": "g:Set", "@value": ["blue", "red"]}` |
| `map` | `g:Map`, as one list of keys and values, in a fixed order of the keys | `{"@type": "g:Map", "@value": ["x", 1, "y", 2]}` |

A `float` or `double` that is not a number is the string `"NaN"`, `"Infinity"` or
`"-Infinity"`.

Two exports of the same graph give the same lines, since sets and maps are written in a
fixed order. The vertices are in the order that the database returns them.

### Values that cannot be exported

The file has no form for values of type `other`, which the viewer cannot read, nor for a
`java.time.Duration`. When the graph holds such values, **Export** asks first:

> **Some values cannot be exported**
> The file has no form for N values of these types, in
> `{label.key, …}`. Export everything else?

**Export without them** writes the file without those properties. Through the API, this
is `GET /api/export?partial=true`.

### What Import reads

**Import** reads a file of up to 256 MiB, in one of two forms:

- One vertex for each JSON object, as above. The objects can be on one line each, or
  over several lines.
- An object with a list of vertices: `{"vertices": [ ... ]}`.

Of each vertex it reads:

| Field | How |
|---|---|
| `id` | Required. |
| `label` | If it is missing, the vertex gets the label `vertex`, as TinkerPop names a vertex without a label. |
| `properties` | Each value, with its meta-properties. A key with several values gets `list` cardinality. The ids of vertex properties are not kept: the graph gives new ones. |
| `outE` | Each edge, with its `id`, `inV` and `properties`. An edge without an id gets one from the graph. |
| `inE` | Ignored, since `outE` has the same edges. |

It reads the typed values above, and also:

- `g:Timestamp`, as a `date`
- a JSON array without a type, as a `list`
- a JSON number without a type, as in GraphSON 1.0: a whole number as a `long`, else a
  `double`

Before it writes anything, the viewer checks the whole file. It refuses the file, and
leaves the graph as it is, when:

- the file is not valid JSON, or has no vertex
- a vertex has no id
- two vertices, or two edges, have the same id
- an edge goes to a vertex that is not in the file
- a value has a type that the viewer does not know, or a JSON object without `@type`

### Ways to import

| Choice in the dialog | Does |
|---|---|
| Neither box | Adds the elements with their ids. If an id of the file is in use in the graph, the import stops before it writes anything. |
| **Delete the current graph first** | Deletes the whole graph, then adds the file. If the import fails, the viewer puts the old graph back. It refuses this when the graph has values of type `other`, which it could not put back. |
| **Give everything new ids** | The graph gives every vertex and edge a new id. The edges follow their vertices. |

The viewer writes 25 elements in each traversal. On a graph with transactions, it writes
the whole file in one transaction. On a graph without them, it undoes a failed import
that only adds: it deletes the vertices that it added.

The steps are in [Back up and restore a graph](../how-to/backup.md).

## Schema file

A schema file holds the labels, property keys, types, connections and counts of a graph,
and none of its values. **Export schema** writes it. **Generate test data…** reads it, as
does `POST /api/schema/read`. It can also be written by hand.

### An example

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

**Export schema** writes all fields, with an indent of two spaces. It puts labels and
connections in order of their count, the largest first, and properties in order of their
key.

### Fields

The top level:

| Field | Type | Required | Means |
|---|---|---|---|
| `format` | string | yes | Always `"graph-traverser/schema"`. |
| `version` | number | yes | Always `1`. |
| `vertices` | list of labels | yes, at least one | The vertex labels. |
| `edges` | list of labels | no | The edge labels. |
| `connections` | list of connections | no | Which edge labels join which vertex labels. |
| `sampled` | bool | no | `true` when some label has more elements than the export looked at. Ignored when read. |

A label:

| Field | Type | Required | Means |
|---|---|---|---|
| `label` | string | yes | The name of the label. |
| `count` | number | no | How many elements have the label. |
| `seen` | number | no | How many of them the export looked at for their properties. |
| `props` | list of properties | no | The property keys of the label. |

A property:

| Field | Type | Required | Means |
|---|---|---|---|
| `key` | string | yes | The name of the property. |
| `on` | number | no | On how many of the elements looked at the property is set. |
| `multi` | bool | no | `true` when a vertex has several values under the key. |
| `types` | object | yes, at least one | For each type, how many elements have a value of that type. |
| `uuids` | number | no | How many of the `string` values are UUIDs written as text. Test data gets as many. |

A connection:

| Field | Type | Required | Means |
|---|---|---|---|
| `from` | string | yes | The vertex label at the start of the edges. |
| `edge` | string | yes | The edge label. |
| `to` | string | yes | The vertex label at the end of the edges. |
| `count` | number | no | How many such edges there are. |

The names of the types are those of [Property types](types.md): `string`, `bool`, `byte`,
`short`, `int`, `long`, `float`, `double`, `bigint`, `bigdecimal`, `uuid`, `date`,
`bytes`, `list`, `set`, `map`, `null` and `other`. Capitals make no difference: `UUID` is
`uuid`.

### What the export looks at

The counts are exact. The properties come from the first elements of each label, as many
as the vertex limit, 2000 by default. `seen` says how many that was for each label.

### Rules for a file

The viewer refuses a file when:

- a field is not one of those above
- `format` or `version` is not as above
- `vertices` is empty
- a label has no name, or a name is in the list twice
- a count is negative
- a property has no `key`, or no `types`
- a type is not one of the names above, or its count is negative
- a connection names a label that `vertices` or `edges` does not list

### How Generate test data uses it

| Field | Use |
|---|---|
| `count` of a label | The share of the vertices that get the label. A missing count counts as 1. |
| `seen` and `on` | How often a property is set: on `on` of `seen` elements. When either is missing or 0, every element gets the property. |
| `multi` | A vertex gets 1 to 3 values under the key. |
| `types` | The type of each value, drawn as often as its count. A count of 0 counts as 1. `null` and `other` are never made. |
| `count` of a connection | The share of the edges. Each connection gets at least one edge. |

The steps are in [Fill a graph with test data](../how-to/test-data.md).

## History file

**Save as file** in the History panel writes what the history holds, as JSON with an
indent of two spaces.

```json
{
  "from": "2026-12-19T09:00:00.000Z",
  "to": "2026-12-19T09:41:07.512Z",
  "notWatched": [
    {"from": "2026-12-19T09:10:02.115Z", "to": "2026-12-19T09:25:40.003Z", "why": "not watching"}
  ],
  "changes": [
    {
      "seen": "2026-12-19T09:30:12.418Z",
      "byYou": false,
      "what": "changed",
      "kind": "vertex",
      "name": "josh",
      "before": {"id": {"t": "long", "v": "4"}, "label": "person", "props": [{"id": {"t": "long", "v": "6"}, "key": "age", "value": {"t": "int", "v": "32"}}]},
      "after": {"id": {"t": "long", "v": "4"}, "label": "person", "props": [{"id": {"t": "long", "v": "71"}, "key": "age", "value": {"t": "int", "v": "33"}}]}
    }
  ]
}
```

| Field | Means |
|---|---|
| `from` | When the history starts: the first read of the graph after the page opened, or the last **Clear**. `null` if the page never read the graph. |
| `to` | When the file was saved. |
| `notWatched` | The times when nobody watched, each with `from`, `to` and `why`. |
| `changes` | The changes, the oldest first. |

All times are in UTC, in ISO 8601 form.

A time when nobody watched is a gap of more than 10 seconds between two reads of the
graph. `why` is `no connection` if the viewer could not reach the graph, and
`not watching` otherwise, such as for a hidden tab or with **Live** off. A gap that is
still open when the file is saved is in the list too.

A change:

| Field | Means |
|---|---|
| `seen` | When the page saw the change. |
| `notBefore` | Only for a change that the page saw after a time when nobody watched. The change happened between `notBefore` and `seen`. |
| `byYou` | `true` for a change made in this page. |
| `what` | `added`, `changed` or `removed`. |
| `kind` | `vertex` or `edge`. |
| `name` | The name of the element at the time, as the viewer showed it. |
| `before` | The whole element before the change. Not there for `added`. |
| `after` | The whole element after the change. Not there for `removed`. |

An element has its `id`, `label` and `props`, and for an edge also `out` and `in`, the
ids of its ends. Values are typed as in the API: `{"t": type, "v": value}`. A property is
`{"id", "key", "value", "meta"}`, with `id` and `meta` only where they exist.

The history keeps at most 5000 changes. The file holds what the history holds.

## CSV

**Export CSV** in the Table tab writes the rows of the listed label.

| Part | Is |
|---|---|
| Name | The label and `.csv`, such as `product.csv` |
| First line | The names of the columns |
| Columns | The columns shown, in their order: `id`, then `from → to` for edges, then the property keys from A to Z, then `edges in` and `edges out` for vertices, if they are shown |
| Rows | Every row that matches the filter, in the order of the sort. Also the rows after the first 1000 that the table shows. |
| Values | As the table shows them. A missing value is empty. Several values under one key are a list, `[a, b]`. `from → to` holds the names of the two ends. |
| Quotes | A value with `"`, `,`, a carriage return or a line feed is in double quotes, with each `"` doubled. |
| Line ends | CR LF, also after the last line |
| Encoding | UTF-8, without a byte order mark |

The file holds no types. A date is text such as `1996-07-04T00:00:00.000Z`, a list is
text such as `[a, b]`.

## Related

- [Back up and restore a graph](../how-to/backup.md)
- [See the shape of your data](../how-to/schema.md)
- [Fill a graph with test data](../how-to/test-data.md)
- [List, sort and export rows](../how-to/table.md)
- [What the history is](../explanation/history.md)
- [Property types](types.md)
- [HTTP API](http-api.md)
