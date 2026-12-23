---
description: The views file of the viewer, field by field, with how times are read, what fits the vertex limit, and what an open view changes.
---

# Views

A view is a named part of the graph that the viewer loads instead of the whole graph. This
page describes the file that `-views` reads, and how a view behaves. To make one, see
[Open only the part you need](../how-to/views.md).

## The file

The file is a JSON list. It holds everything that people can choose from, in order. A page
opens with the first view, or with the one that this browser had open last.

```json
[
  {
    "name": "Recent orders",
    "about": "New orders, with their customers and products.",
    "start": "g.V().hasLabel('order')",
    "time": "createdAt",
    "ranges": ["1d", "7d", "30d"],
    "edges": "both()"
  },
  {
    "name": "German customers",
    "start": "g.V().has('customer', 'country', 'Germany')",
    "edges": "out('placed')"
  },
  { "name": "Everything", "whole": true }
]
```

| Field | Needed | Meaning |
|---|---|---|
| `name` | yes | The name in the menu. Each name is used once. |
| `about` | no | A sentence about the view, behind **?**. |
| `start` | yes, or `whole` | What the view starts from: a traversal that gives vertices or edges, or a list of them. Each starts with `g.`. |
| `edges` | no | Which edges to follow from each vertex of `start`, as a traversal such as `both()` or `out('placed')`. What is at the other end comes along. For an edge, it runs from both of its ends. |
| `time` | with `ranges` | The property of `start` that says when. See [Times](#times). |
| `ranges` | with `time` | How far back people can look. A page starts with the first. |
| `whole` | no | `true` for the whole graph, up to the vertex limit. The view then has only a name and an `about`. |

The viewer reads the file when it starts. A mistake that the text shows, such as an
unknown field or a missing `start`, stops the program with an error. A mistake that only
the database finds shows when someone opens the view.

## What there is to choose

| The viewer has | This browser has | The page opens with | The view bar |
|---|---|---|---|
| no `-views` | no saved views | the whole graph | hidden |
| no `-views` | saved views | the whole graph | the whole graph and the saved views |
| `-views` | no saved views | the first view of the file | the views of the file |
| `-views` | saved views | the first view of the file | the views of the file, then the saved ones |

With `-views`, the whole graph is in the menu only if the file has a view with
`"whole": true`. After the first visit, a page opens with the view that was open last.

## What a view loads

1. The vertices that `start` gives. For edges, both ends of each.
2. The vertices at the other end of the `edges` from those.
3. Every edge between all of these, up to 20,000. A view with a time leaves out older
   edges of a label that `start` gave.

The viewer runs `start` with TinkerPop's `ReadOnlyStrategy`, so a view cannot change the
graph.

A `limit()` in `edges` counts for each vertex of `start`. A `limit()` in `start` of a view
with a time takes effect before the viewer looks at the time. So leave it out.

## Times {#times}

The property can have one of these forms. The viewer looks at one value to find out which,
so use the same form everywhere.

| Form | Example |
|---|---|
| A date | a Gremlin `date` |
| Seconds since 1970, as a whole number | `1782125520` |
| Milliseconds since 1970, as a whole number | `1782125520000` |
| Text that starts with the year, in UTC | `2026-06-22T10:52:00Z`, `2026-06-22` |

A whole number below 100,000,000,000 counts as seconds. Microseconds, nanoseconds, and
numbers stored as text do not work.

A range is a whole number with a unit: `30m` (minutes), `12h`, `7d`, `4w` or `1y`, up to 100
years. The property can be on the vertices or on the edges that `start` gives. What has no
such property is left out.

!!! tip "Speed on a large graph"
    The database looks for every value from a time on. Give it an index for that, if it has
    one for ranges. Without an index, it reads every element that `start` matches.

## When it does not fit

A view loads at most as many vertices as the [vertex limit](limits.md). When it gives more:

- A view with a time keeps the newest. The view bar says how far back it goes, as in
  **Full: goes back to Dec 16, 10:32 only**.
- Another view keeps what the database gives first. The view bar says **Full: there is
  more**.

One order with its products is kept or left out as a whole.

## What an open view changes

- **Search** and the **Schema** tab still cover the whole graph. A hit outside the view is
  added to the canvas.
- **Back** takes away what the last step added. **Reset** returns to exactly what the view
  gives.
- **Export** still exports the whole graph.
- The **History** does not list what leaves the view, because that may still be in the
  graph. An existing vertex that comes into the view is listed as added.

## Views that people save

Someone who may use the console can save views in the browser. They are kept in that
browser, for that person only, and have the same fields. The viewer runs them as it runs
the console: with `-console traversals`, they can hold traversals only. With the console
off, saved views do not show.

At most 50 different saved views can be open at once, over all browsers.

## Views are not access control {#not-access-control}

A view says what a page opens with. It does not stop anyone from reading the rest: search,
**Expand** and the console reach the whole graph. To limit what people can read, give the
viewer a database user or a traversal source that has only that.

## Related

- [Open only the part you need](../how-to/views.md)
- [Cut a large graph down to size](../tutorials/large-graph.md)
- [How the viewer stays live](../explanation/live.md): why many people can share a view.
- [Limits and timings](limits.md)
