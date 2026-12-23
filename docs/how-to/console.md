---
description: Run Gremlin in the viewer's console, use its suggestions and earlier queries, read the results as a table, and show them on the graph.
---

# Run Gremlin in the console

Use the console when a question needs a query: a count, a path, a filter on edges, or a
change to many elements at once. It runs Gremlin on the same database, and can put what
it finds on the canvas.

!!! warning "By default, the console runs any code on the Gremlin Server"
    The console sends scripts, so it can run any Groovy code that the server allows, not
    only Gremlin. Start the viewer with `-console traversals` to allow Gremlin
    traversals only, or `-console off` to remove the console. A viewer started with
    `-read-only` has no console.

## Run a query

1. Press ++grave++, or click **Console** in the top bar. The console opens at the
   bottom right.
2. Type a query, such as `g.V().hasLabel('product').count()`.
3. Press ++ctrl+enter++, or click **Run**.

The result appears under the box, with the number of results and the time it took.

After each query, the viewer reads the graph again. A query that changes the graph shows
its changes on the canvas and in the **History**.

## Get help as you type

- Type a dot after a step, and the console suggests the next steps.
- Inside quotes, it suggests the graph's labels and property keys.
- Press ++ctrl+space++ to ask for suggestions anywhere.

Press ++up++ and ++down++ to choose, and ++enter++ or ++tab++ to take one. Press
++escape++ to close the list.

<figure class="gt-shot gt-shot--half" markdown="span">
  ![The console with g.V().hasLabel('pro typed, and a suggestion below: product, a vertex label.](../assets/shots/console-suggest-light.webp#only-light){ loading=lazy }
  ![The console with g.V().hasLabel('pro typed, and a suggestion below: product, a vertex label.](../assets/shots/console-suggest-dark.webp#only-dark){ loading=lazy }
  <figcaption>Inside quotes, the console suggests the labels and keys that the graph has.</figcaption>
</figure>

## Run an earlier query again

- Press ++up++ at the very start of the box to bring back the previous query. Press it
  again to go further back.
- Open the **Queries** menu to choose one of the last 12 queries, or an example.

## Read the results

- When each result is a map, such as from `valueMap()` or `project()`, the results are a
  table with one column for each key.
- Otherwise each result is a row, with its type on the right.
- Click **Show as JSON** to see the results as JSON.

<figure class="gt-shot" markdown="span">
  ![The console with a project() query and its seven results as a table with the columns name, price and stock.](../assets/shots/console-table-light.webp#only-light){ loading=lazy }
  ![The console with a project() query and its seven results as a table with the columns name, price and stock.](../assets/shots/console-table-dark.webp#only-dark){ loading=lazy }
  <figcaption><code>project()</code> gives one column for each key.</figcaption>
</figure>

The console shows at most 1,000 results. It says **First 1,000 of** and the total when
there are more.

## Show the results on the graph

When the results hold vertices, the console offers **Show 12 vertices on the graph**, with
their number. Click it. The canvas shows only those vertices. It also finds vertices
inside paths, lists and maps, so `g.V(1).out().path()` works too.

Press ++b++ to go back to what the canvas showed before.

To open what a query finds again later, with its neighbours and always up to date, click
**Save as view**. See [Open only the part you need](views.md).

!!! tip "Find, then look"
    A query that returns vertices is a search that the search box cannot do. For
    example, the orders that no customer placed:
    `g.V().hasLabel('order').not(bothE('placed'))`. Run it, then show the result on the
    graph.

## If something goes wrong

| Problem | Cause | Fix |
|---|---|---|
| There is no **Console** button | The viewer runs with `-console off` or `-read-only`, or your role may not use it. | Ask whoever runs the viewer. |
| An error about a script, a class or a method | The viewer runs with `-console traversals`, which takes Gremlin traversals only. | Write the query as one traversal that starts with `g`. |
| The query stops with a timeout | It ran longer than the query timeout, 30 seconds by default. | Add a `limit()`, or start the viewer with a longer `-query-timeout`. |

## Related

- [Security without a login](../explanation/security.md): what each console mode allows.
- [Command line and environment](../reference/options.md): `-console` and
  `-query-timeout`.
- [Keyboard and mouse](../reference/keyboard.md)
