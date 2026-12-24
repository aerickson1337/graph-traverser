---
description: Narrow the canvas to one vertex and its neighbours, add more step by step, hide what is in the way, and step back.
---

# Follow a vertex's connections

Use this guide to answer questions like "what is this customer joined to?" on a graph
that is too large to read at once. You narrow the canvas to a few vertices, then add
their neighbours one step at a time.

## Show one vertex and its neighbours

1. Select the vertex. Click it, or find it with ++slash++.
2. Double-click it, or click **Focus** in the right pane.

The canvas shows only the vertex and the vertices it is joined to. A note above the
canvas says how many of the loaded vertices it shows.

For an edge, **Focus** shows the edge and its two ends.

A number after a caption, such as **order 10643 +5**, counts the neighbours of that
vertex that the canvas does not show yet.

## Add the neighbours of another vertex

1. Select a vertex on the canvas.
2. Press ++e++, or click **Expand**.

The vertex's neighbours join what the canvas shows. Nothing else changes.

**Expand** is available when the canvas shows part of the graph. On the whole graph
there is nothing to add, unless the graph is larger than the limit. See
[Work with a graph larger than the limit](large-graphs.md).

## Follow one edge in the right pane

When a vertex has many neighbours, the right pane can be quicker than the canvas.

1. Select the vertex.
2. In the right pane, find **Edges**. It groups the edges by label and direction:
   `contains →` for edges going out, `← placed` for edges coming in.
3. Click the name of a vertex in a group to select that vertex.
4. Click **edge** at the end of a line to select the edge itself.

A group with more than 12 edges starts closed. Click its name to open it.

## Select several vertices

- To add one vertex to the selection, hold ++shift++ and click it.
- To select all vertices in an area, hold ++shift++ and drag a box around them.

The right pane lists what is selected, with these actions:

| Action | Does |
|---|---|
| **Show only these** | The canvas shows only the selected elements. |
| **Hide** | The canvas stops showing them. |
| **Copy as JSON** | Copies all of them to the clipboard. |
| **Delete** | Deletes them from the graph, after you confirm. |

<figure class="gt-shot" markdown="span">
  ![Chai with the orders that contain it. A box selection has selected many of them, and the right pane lists them with the buttons Show only these, Hide, Copy as JSON and Delete.](../assets/shots/neighborhood-several-light.webp#only-light){ width="1280" height="800" loading=lazy }
  ![Chai with the orders that contain it. A box selection has selected many of them, and the right pane lists them with the buttons Show only these, Hide, Copy as JSON and Delete.](../assets/shots/neighborhood-several-dark.webp#only-dark){ width="1280" height="800" loading=lazy }
  <figcaption>A box selection with <kbd>Shift</kbd> and drag. The right pane acts on all of them.</figcaption>
</figure>

## Hide what is in the way

- To hide one vertex, select it and click **Hide** in the right pane.
- To hide every vertex or edge of a label, clear its checkbox in the left pane.

Hiding changes only the canvas. The graph keeps the elements.

## Step back

- Press ++b++, or click **Back**, to return to what the canvas showed before the last
  **Focus**, double-click, **Expand**, **Hide**, **Show only these** or **Reset**.
- Press ++s++, or click **Reset**, to undo everything at once: what you narrowed, hid or
  added.

Vertices return to where they were before you narrowed the canvas. A step back over
**Expand** or **Hide** moves nothing else.

## Show it to someone else

Press ++l++, or click **Share**, to copy a link. It opens the viewer with the same
vertices, labels and selection. The places on the canvas can differ, and the graph is as it
is when they open the link.

## Related

- [Find vertices and edges](find.md): start from a search instead of a click.
- [Links](../reference/links.md): what a link holds, and how to write one yourself.
- [Make a busy graph readable](readable.md): captions, labels and layout.
- [Keyboard and mouse](../reference/keyboard.md): every shortcut.
