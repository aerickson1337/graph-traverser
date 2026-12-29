---
description: Choose what is written under each vertex, hide labels and lone vertices, control how many captions show, and arrange the picture again.
---

# Make a busy graph readable

Use this guide when the canvas is a tangle: too many vertices, captions on top of each
other, or captions that say nothing useful. Each section is a separate fix. Use the ones
you need.

## Choose what is written under a vertex

By default a vertex shows its label, which says little when there are hundreds of
`order` vertices. Each label can show one of its properties instead:

1. In the left pane, find the label, such as **order**.
2. Open the menu next to its count. It says **auto**.
3. Choose a property, such as `orderDate`.

Every vertex with that label now shows that property's value. `(id)` shows the id, and
`(label)` the label. **auto** goes back to the default.

<figure class="gt-shot" markdown="span">
  ![A customer with its six orders. Each order shows its orderDate, such as 1997-08-25T00:00:00.000Z, instead of its name.](../assets/shots/readable-caption-light.webp#only-light){ width="1280" height="800" loading=lazy }
  ![A customer with its six orders. Each order shows its orderDate, such as 1997-08-25T00:00:00.000Z, instead of its name.](../assets/shots/readable-caption-dark.webp#only-dark){ width="1280" height="800" loading=lazy }
  <figcaption>The orders of one customer, captioned by date.</figcaption>
</figure>

The browser remembers your choice for this viewer. To set the default for everyone, start
the viewer with `-caption`:

```sh
graph-traverser -url ws://localhost:8182/gremlin -caption name,code
```

The viewer tries the keys in order, so a vertex with no `name` shows its `code`. To pick
a key for one label only, write `label=key`: `-caption airport=code,name`. The full
syntax is in [Command line and environment](../reference/options.md).

## Hide the labels you do not need

In the left pane, clear the checkbox of each label that is in the way. This works for
vertex labels and for edge labels. The elements stay in the graph, and a search still
finds them.

## Hide vertices with no visible edge

Select **Hide unconnected** in the left pane, under **Layout**. A vertex with no visible
edge to another vertex leaves the canvas. This is useful after you hide a label: its
neighbours are often left alone.

A selected vertex stays visible even when it has no edge. When vertices are hidden this
way, a note above the canvas says how many, with a **Show** link.

## Choose how many captions show

The **Labels** menu, under **Layout**, decides which vertices show a caption:

| Setting | Shows captions on |
|---|---|
| **Auto** | as many vertices as fit without overlap, the best connected first. Zoom in to see more. |
| **All** | every vertex. |
| **On hover** | only the vertex under the pointer, and the selection and its neighbours. |

## Arrange the picture again

- Press ++a++, or click **Arrange**, to lay out what the canvas shows again.
- For **Arrange as**, choose **Rings** to see how far everything is from one vertex. Select
  the vertex first, or click **Arrange** after you select another. A graph in which most
  vertices are joined to each other stays a knot in rings too.
- Select **Auto-arrange** to arrange again each time vertices or edges come or go.
- Press ++f++, or click **Fit**, to fit everything into the canvas.

Without **Auto-arrange**, new vertices go to a free place near a neighbour, and the rest
of the picture stays where it is. You can also drag any vertex to a new place. The
browser remembers the places, so the picture is the same at your next visit, unless much
of the graph has changed.

A large graph shows a rough layout first, with the note **Tidying up…** until the better
one is ready. You can search, click and zoom in the meantime. Dragging a vertex keeps the
places as they are.

<figure class="gt-shot" markdown="span">
  ![The Northwind graph without orders and customers, with lone vertices hidden and captions only on hover: products in clusters around their categories and suppliers.](../assets/shots/readable-tidy-light.webp#only-light){ width="1280" height="800" loading=lazy }
  ![The Northwind graph without orders and customers, with lone vertices hidden and captions only on hover: products in clusters around their categories and suppliers.](../assets/shots/readable-tidy-dark.webp#only-dark){ width="1280" height="800" loading=lazy }
  <figcaption>Two labels hidden, <strong>Hide unconnected</strong> on, captions on hover, then <strong>Arrange</strong>.</figcaption>
</figure>

## Switch between light and dark

Click **◐** at the right end of the top bar. The browser remembers the choice. Until you
choose, the viewer follows your system's setting.

## Related

- [Follow a vertex's connections](neighborhood.md): show fewer vertices instead of
  tidying all of them.
- [Work with a graph larger than the limit](large-graphs.md)
- [The screen](../reference/screen.md): every control of the left pane.
