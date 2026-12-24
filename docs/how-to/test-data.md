---
description: Export a graph's schema, write one by hand, and fill a graph with made-up vertices and edges that fit it, the same way each time.
---

# Fill a graph with test data

Use this guide when you need a graph to test against: for your application's tests, for a
demo, or to see how the viewer handles more data. The viewer makes up vertices and edges
that fit a schema: the same labels, properties, types and connections, in the same
proportions. It never copies a value from the graph.

## Save the schema of a graph

1. Click **Schema** in the top bar.
2. Click **Export schema**.

The browser downloads a file named like `schema-20261219-093000.json`. It holds the
labels, the properties with their types, the connections, and the counts. It holds no
values. You can share it, or keep it next to your application's code as a record of
what the data should look like.

## Generate data from the graph's own schema

1. Click **Schema** in the top bar.
2. Click **Generate test data…**.
3. Leave **Schema** at **The one this graph has**.
4. In **Vertices**, type how many vertices to make.
5. In **Seed**, type a number. The same seed gives the same data.
6. Leave **Mark everything with testData = true** selected.
7. Click **Generate**.

<figure class="gt-shot gt-shot--half" markdown="span">
  ![The Generate test data dialog: the schema of this graph with 3 vertex labels and 2 edge labels, which makes about 552 edges too, 300 vertices, seed 42, and the checkbox Mark everything with testData = true.](../assets/shots/testdata-dialog-light.webp#only-light){ loading=lazy }
  ![The Generate test data dialog: the schema of this graph with 3 vertex labels and 2 edge labels, which makes about 552 edges too, 300 vertices, seed 42, and the checkbox Mark everything with testData = true.](../assets/shots/testdata-dialog-dark.webp#only-dark){ loading=lazy }
  <figcaption>The dialog says how many edges the vertices bring with them.</figcaption>
</figure>

The new elements join the graph. What was in it stays. Each vertex and edge gets a new
id, and a property `testData` set to `true`.

<figure class="gt-shot" markdown="span">
  ![The shop graph after the generation: hundreds of new customers, orders and teas, with made-up names, joined by placed and contains edges.](../assets/shots/testdata-graph-light.webp#only-light){ width="1280" height="900" loading=lazy }
  ![The shop graph after the generation: hundreds of new customers, orders and teas, with made-up names, joined by placed and contains edges.](../assets/shots/testdata-graph-dark.webp#only-dark){ width="1280" height="900" loading=lazy }
  <figcaption>300 made-up vertices in the shop's shape. Names, emails and prices look like the real kind.</figcaption>
</figure>

The values follow the names of the properties: an `email` looks like an email address,
a `price` like a price, a `name` like the name of a person on a `customer`. Dates fall in
the last two years, so they differ from one day to the next, even with the same seed.

## Generate data from a schema file

Use a file to fill an empty graph, or a graph with another shape.

1. Click **Schema**, then **Generate test data…**.
2. In **Schema**, choose **From a file**.
3. Drop the schema file on the dialog, or choose it with the file chooser in the zone.
   You can also paste its JSON.
4. Type the numbers in **Vertices** and **Seed**.
5. Click **Generate**.

On an empty graph, the Schema tab offers **Generate test data…** in the middle of the
page.

## Write a schema by hand

A schema file can be short. Counts can be left out. This one makes people and teams:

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

The numbers under `types` are weights: `{"int": 3, "string": 1}` makes an `int` three
times as often as a `string`. [File formats](../reference/files.md) lists every field.

## Remove the test data

Run this in the console:

```groovy
g.V().has('testData', true).drop()
```

It removes the made-up vertices, and their edges with them. This works only if **Mark
everything with testData = true** was selected.

## If something goes wrong

| Problem | Cause | Fix |
|---|---|---|
| **Generate** stays greyed out | The dialog has not read a schema yet. | Choose a file, or paste valid schema JSON. The line under the zone says what is wrong. |
| **that would make more than 20000 edges** | The connections in the schema make too many edges for this number of vertices. | Ask for fewer vertices. |
| **Expected an id that is convertible to class java.util.UUID** (up to v0.8.0) | A TinkerTransactionGraph with `edgeIdManager=UUID` and no UUID for its vertices cannot make vertex ids. | Set `gremlin.tinkergraph.vertexIdManager=UUID`, or use a later version, which makes the ids itself. |
| There is no **Generate test data…** | The viewer is read-only, or your role may not generate. | Ask whoever runs the viewer. |

## Related

- [File formats](../reference/files.md): the schema file.
- [See the shape of your data](schema.md)
- [Back up and restore a graph](backup.md)
