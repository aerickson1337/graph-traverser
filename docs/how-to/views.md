---
description: Make a view that opens one part of a large graph, limit it to the last day or month, and offer views to everyone who uses the viewer.
---

# Open only the part you need

A view loads one part of the graph: what it starts from, and what comes along with that.
Use one when the graph is too large to open whole, or when you need the same part again and
again. If you have not made one before, start with the tutorial
[Cut a large graph down to size](../tutorials/large-graph.md).

## Before you start

To save a view, you need the console. A viewer started with `-read-only` or `-console off`
has none, and shows only the views that it offers to everyone.

## Make a view

1. Open the **Views** tab, and click **New view**.
2. In **Start from**, choose a label, such as `order`. To take only some of them, choose a
   property after **where**, and then its value.
3. In **Edges**, choose which edges to follow from there. What is at their other end comes
   along. **All** takes every neighbour.
4. Click **Preview** to see how much that is, before you save it.
5. Change the **Name** if you want another one. Click **Save and open**.

<figure class="gt-shot" markdown="span">
  ![The Views tab with a new view. Start from is order. The edges contains and placed are chosen, the time is orderDate, and the choices for how far back are 1 day, 7 days and 30 days.](../assets/shots/views-form-light.webp#only-light){ loading=lazy }
  ![The Views tab with a new view. Start from is order. The edges contains and placed are chosen, the time is orderDate, and the choices for how far back are 1 day, 7 days and 30 days.](../assets/shots/views-form-dark.webp#only-dark){ loading=lazy }
  <figcaption>The lists hold the labels, edges, properties and values that your graph has.</figcaption>
</figure>

The view opens, and a bar above the canvas shows its name. If something is wrong with it,
the builder says what, and nothing is saved. The view is saved in this browser only.

## Look back only an hour, a day or a month

If each order or event says when it happened, the view can show only the newest:

1. In **Time**, choose the property that says when. The list shows the ones that the
   viewer found, each with one value.
2. In **How far back**, click the lengths to offer. For another length, type a number,
   choose minutes, hours, days, weeks or years, and click **Add**. **×** takes it away.

The view opens with the shortest length. The buttons in the view bar change how far back it
looks. New elements appear while the page is open.

The property can be a date, or seconds or milliseconds since 1970. It can be on vertices or
on edges. If the list does not have it, choose **Another property…** and type its name.

## Use your own Gremlin

The lists cover one label and one value. For anything else, write the traversal:

- In the builder, click **Edit as Gremlin** next to **Start from** or **Edges**.
- Or write and test a query in the console, and click **Save as view**. The Views tab opens
  with a new view that starts from that query.

For example, this starts from the customers of two countries:

```groovy
g.V().has('customer', 'country', within('France', 'Spain'))
```

In **Edges**, `out('placed')` follows one label in one direction. Leave out `limit()` in
**Start from** if the view has a time: it takes its pick before the viewer looks at the time.

## Change or delete a view

1. In the **Views** tab, choose the view under **Saved in this browser**.
2. Change it, and click **Save and open**. Or click **Delete**.

A view under **For everyone** comes from the viewer, so you cannot change it. **Make a
copy** gives you one of your own that starts the same.

## Offer views to everyone

1. Save a view, and check that it shows what people need.
2. In the **Views** tab, choose it and click **Copy as JSON**.
3. Make a file such as `views.json`. Put the copied view in a list:

    ```json
    [
      {
        "name": "Recent orders",
        "start": ["g.V().hasLabel('order')"],
        "edges": "both()",
        "time": "createdAt",
        "ranges": ["1d", "7d", "30d"]
      },
      { "name": "Everything", "whole": true }
    ]
    ```

4. Start the viewer with the file:

    ```sh
    graph-traverser -url ws://localhost:8182/gremlin -views views.json
    ```

The file is the whole menu. Its first view is what a new visitor sees. Put
`{ "name": "Everything", "whole": true }` first if the whole graph is the better start. Leave
it out if the graph is too heavy to open.

With Docker, mount the file and name it with `GRAPH_TRAVERSER_VIEWS`:

```sh
docker run -v "$PWD/views.json:/views.json:ro" -e GRAPH_TRAVERSER_VIEWS=/views.json ...
```

In a Go program, set [`Options.Views`](../reference/go-viewer.md#views).

!!! warning "A view hides nothing"
    People can still reach the rest of the graph with search and **Expand**. Do not use a
    view to keep data from someone.

## If something goes wrong

| Problem | Cause | Fix |
|---|---|---|
| There is no **Views** tab, or no **New view** in it | The console is off, or your role may not use it. | Ask whoever runs the viewer to offer the view. |
| **Nothing in … in the last 1 day** | Nothing is that new, or the name of the property has a mistake. | Choose a longer time. Click **?** to see the property. |
| **Full: goes back to … only** | The view gives more than the vertex limit. | Choose fewer **Edges**, or a shorter time. Or raise `-limit`. |
| The view opens slowly | The database has no index for the time, so it reads every element. | Add an index. Start from fewer elements, such as one label. |
| The viewer stops with an error about `-views` | The file has a mistake. The error names the view. | Compare it with [the reference](../reference/views.md). |

## Related

- [Views](../reference/views.md): every field of the file.
- [Work with a graph larger than the limit](large-graphs.md): search and expand beyond
  what is loaded.
- [How the viewer stays live](../explanation/live.md): what a view costs the database.
