---
description: Addresses that open the viewer at a vertex, an edge, a search or a view, and how to make them.
---

# Links

An address with something after the `#` opens the viewer at that place.

| Link | Opens |
|---|---|
| `http://localhost:8183/#id=1037` | The vertex with this id and its neighbours, or the edge with this id and its ends |
| `http://localhost:8183/#find=label:order freight:>100` | All that a [search](search.md) finds |
| `http://localhost:8183/#view=Late orders` | A [view](views.md) that the viewer offers |
| `http://localhost:8183/#view=Late orders&range=7d` | The same, for one of its time ranges |

`view` can stand before `id` or `find`, as in `#view=Late orders&id=1037`. If a link has
both `id` and `find`, the viewer uses `id`.

To copy a link to a vertex or an edge, select it and click **Copy link** in the right pane.

## Rules

- Write a space as `%20`, `&` as `%26`, `+` as `%2B` and `%` as `%25`. Browsers accept a
  space too, but many programs end a link there.
- The id is the text that the right pane shows. It has no type: the viewer finds the element
  that has it. If the element is not loaded, the viewer looks through the whole graph,
  which can take a while on a large one.
- After the page opened the link, it removes the part after the `#` from the address. A
  reload opens the page as usual.
- A view that is saved in a browser has no link that works in another browser.
- If the graph does not have what the link names, the page says so and shows the graph.

The part after the `#` stays in the browser. It is not sent to the server, and is not in its
log. A link gives no rights: whoever opens it needs access to the viewer.
