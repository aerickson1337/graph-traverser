---
description: Explore a graph with more vertices than the viewer loads at once, by search, focus and expand, and change the limit.
---

# Work with a graph larger than the limit

The viewer loads at most 2,000 vertices at once, by default. Use this guide when your
graph has more, and the canvas shows this note:

> This graph is larger than the limit of 2,000, so only part of it is loaded. Search
> looks at all of it.

<figure class="gt-shot" markdown="span">
  ![The full air routes graph: 2,000 of its 3,749 airports are loaded. A note above the canvas says the graph is larger than the limit and that search looks at all of it.](../assets/shots/large-partial-light.webp#only-light){ width="1280" height="800" loading=lazy }
  ![The full air routes graph: 2,000 of its 3,749 airports are loaded. A note above the canvas says the graph is larger than the limit and that search looks at all of it.](../assets/shots/large-partial-dark.webp#only-dark){ width="1280" height="800" loading=lazy }
  <figcaption>The air routes graph has 3,749 vertices. The viewer loaded 2,000 of them, and the routes between those.</figcaption>
</figure>

The loaded part is whichever vertices the database returns first. It is not a sample,
and it is not "the important ones". So do not read the shape of the whole graph from it.
Start from what you are looking for instead.

!!! tip "Do you need the same part again?"
    If you or your team open the same part each time, such as the last week or one
    customer, make a [view](views.md) of it. A view opens with what belongs together, and
    its reads are shared.

## Find a vertex that is not loaded

Search works on the whole graph:

1. Press ++slash++, and type a search, such as `code:=LHR`.
2. Choose the hit.

The viewer loads the hit and adds it to the canvas. On a graph above the limit, the
database answers the search. It returns at most 50 vertices and 50 edges. Type more to
narrow a search that finds more.

## Load a vertex's neighbours

1. Select the vertex.
2. Double-click it, or click **Focus**, to show it with its neighbours.
3. Press ++e++, or click **Expand**, on a neighbour to add its neighbours too.

Both load the neighbours from the database, also those that were not loaded. Above the
limit, **Expand** is available even when the canvas shows everything that is loaded.

The viewer loads at most 200 neighbours at a time. When a vertex has more, a message says
**This vertex has a lot of neighbors. Only 200 of them were added.**

<figure class="gt-shot" markdown="span">
  ![London Heathrow, focused, with about two hundred airports around it.](../assets/shots/large-focus-light.webp#only-light){ width="1280" height="800" loading=lazy }
  ![London Heathrow, focused, with about two hundred airports around it.](../assets/shots/large-focus-dark.webp#only-dark){ width="1280" height="800" loading=lazy }
  <figcaption>LHR, found by search and focused. Its neighbours came from the database, loaded or not.</figcaption>
</figure>

## Let go of what you loaded

- Press ++b++, or click **Back**, to take away what the last step loaded.
- Press ++s++, or click **Reset**, to return to the part that the page started with.

The page then no longer reads those vertices every few seconds. They stay in the graph.

## Know what covers the whole graph

| Covers the whole graph | Covers only the loaded part |
|---|---|
| Search, and **Show all in the graph**: the loaded matches, and up to 50 vertices and 50 edges more | The left pane's counts, and the **Table** tab |
| **Focus** and **Expand** | **Reset**: it returns to the part that the page started with |
| The **Schema** tab's counts | The **History**: changes outside the loaded part do not show |
| **Export** | Saved searches' counts, shown with a **+** |
| The **Console** | |

## Change the limit

Start the viewer with `-limit`:

```sh
graph-traverser -url ws://localhost:8182/gremlin -limit 5000
```

A higher limit shows more at once, but the browser draws more, and each refresh reads
more. Above a few thousand vertices, the canvas becomes slow in most browsers.

!!! note "Above the limit, each browser reads on its own"
    On a graph that fits the limit, one read every 3 seconds serves every open browser.
    Above the limit, each browser reads its own loaded part every 3 seconds. Many open
    browsers on a large graph mean more reads. A [view](views.md) does not have this
    problem: one read serves everyone who has it open. [How the viewer stays
    live](../explanation/live.md) explains why.

The viewer also loads at most 20,000 edges. When there are more, the canvas says
**The graph has too many edges to load them all.**

## Related

- [Open only the part you need](views.md)
- [Find vertices and edges](find.md)
- [Follow a vertex's connections](neighborhood.md)
- [Limits and timings](../reference/limits.md): every limit in one table.
