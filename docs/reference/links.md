---
description: Addresses that open the viewer at a vertex, an edge, a search, a view or a whole canvas, and how to make them.
---

# Links

An address with something after the `#` opens the viewer at that place.

| Link | Opens |
|---|---|
| `http://localhost:8183/#id=1037` | The vertex with this id and its neighbours |
| `http://localhost:8183/#edge=16425` | The edge with this id and its ends |
| `http://localhost:8183/#find=label:order freight:>100` | All that a [search](search.md) finds |
| `http://localhost:8183/#view=Late orders` | A [view](views.md) that the viewer offers |
| `http://localhost:8183/#view=Late orders&range=7d` | The same, for one of its time ranges |

Two buttons copy a link. A message says which one you have:

| Button | Copies a link to | Message |
|---|---|---|
| **Copy link**, in the right pane | The selected vertex with its neighbours, or the selected edge with its ends | **Copied a link to the vertex** and its name, or **Copied a link to this edge** and its label |
| **Share**, above the canvas | All that the canvas shows | **Copied a link to the whole canvas** |

`?show=canvas` before the `#` shows the canvas alone, without tabs and panes, such as
`http://localhost:8183/?show=canvas#id=1037`. It is for a
[small frame in another page](../how-to/frame.md#show-a-small-graph-in-a-page).

## Share what is on the canvas

**Share** above the canvas, or ++l++, copies a link to what you see: the open view, what you
focused, searched, expanded and hid, the labels that are off, and what is selected.

The link holds what you did, and not what you got. So it stays short when the canvas is
full:

```text
http://localhost:8183/#view=Whole%20graph&ids=int&id=1037&expand=10643,10692&hide=9
```

- Whoever opens it sees the graph as it is then. A new neighbour of the vertex shows. If one
  of several vertices is gone, the page says so and shows the rest.
- If the graph changed before you share, the link still shows what you see. The page adds or
  hides the vertices that the steps would now get wrong.
- The vertices can be in other places than on your screen.
- A vertex with more neighbours than the [limit](limits.md) can show others of them, and a
  selection among those can be lost.
- On a graph larger than the limit, a search gives the first 50 vertices that match. Others
  that you had loaded before are in the link with their ids.
- A vertex that no step explains, such as a result of the console, is in the link with its
  id. A link of more than 4,000 characters is refused, because many programs cut it. The
  selection is left out first.
- A view that is saved in your browser cannot be shared this way. The Views tab can copy it
  for the file of the server.

## The parts of a link

The page does what the parts say, from left to right. `ids`, `list` and `text` stand for
your own values.

| Part | Does |
|---|---|
| `view=name`, `range=7d` | Opens a view, before all else |
| `id=1037`, `edge=16425` | Shows only this and what is next to it, as Focus does |
| `find=text` | Shows only what a search finds |
| `show=ids` | Shows only these vertices |
| `add=ids` | Shows these vertices too |
| `with=text` | Loads what a search finds, and keeps the rest |
| `expand=ids` | Adds the neighbours of each of these vertices |
| `hide=ids` | Hides these vertices |
| `without=list` | Turns labels off: `v:order` for vertices, `e:placed` for edges |
| `unconnected=hidden` | Hides vertices without a visible edge |
| `select=ids`, `select-edge=ids` | Selects these |
| `ids=type` | Says of what type the ids of vertices are, such as `long` or `uuid` |

## Rules

- `id=` is for vertices and `edge=` is for edges. A link from version 0.9.0 that has an edge
  in `id=` no longer opens. Write `edge=` in it.
- Put commas between several ids. In a list, write a comma that is part of an id as `%252C`.
  For `id=` and `edge=`, which take one id, write it as it is.
- Write a space as `%20`, `&` as `%26`, `+` as `%2B` and `%` as `%25`. Browsers accept a
  space too, but many programs end a link there.
- The id is the text that the right pane shows. Without `ids`, it can be of any type: if the
  element is not loaded, the viewer looks through the whole graph for it. That can take a
  while on a large one.
- The address keeps the link until the canvas shows something else. Until then, you can
  reload the page or copy the address.
- If the graph does not have the vertex of `id=`, the edge of `edge=` or a match for `find=`,
  the page says so, shows the graph, and leaves out the other parts.
- If you do something else while a link loads, the rest of the link is left out.

The part after the `#` stays in the browser. It is not sent to the server, and is not in its
log. A link gives no rights: whoever opens it needs access to the viewer.
