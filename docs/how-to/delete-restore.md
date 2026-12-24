---
description: Delete vertices and edges, and recreate a deleted vertex from the history with its properties.
---

# Delete, and bring a vertex back

Use this guide to remove elements from the graph, and to undo a deletion that you made
while the page was open. There is no undo button: a deletion is written at once. The
**History** keeps what it saw, so you can create a deleted vertex again.

## Delete elements

1. Select the elements: click one, or select several with ++shift++.
2. Press ++delete++ or ++backspace++, or click **Delete** in the right pane.
3. Read the dialog. It says how many edges go with the vertices.
4. Click **Delete**.

<figure class="gt-shot gt-shot--half" markdown="span">
  ![The dialog Delete "vadas"? with the text: This cannot be undone. 1 edge attached to it will go too.](../assets/shots/edit-delete-light.webp#only-light){ loading=lazy }
  ![The dialog Delete "vadas"? with the text: This cannot be undone. 1 edge attached to it will go too.](../assets/shots/edit-delete-dark.webp#only-dark){ loading=lazy }
  <figcaption>The viewer counts the edges before it asks.</figcaption>
</figure>

A deleted vertex takes all its edges with it, also edges that the canvas does not show.

## Bring a vertex back

You can bring back a vertex that the **History** saw deleted, while the page is still
open.

1. If the history is folded to one line at the bottom of the screen, click **History**.
2. Click the line of the deletion. It starts with <span class="gt-sign gt-sign--removed">−</span>
   and says **removed**.
3. Read the right pane. It shows the vertex as it was last seen.
4. Click **Create it again…**. A **New vertex** form opens with its label and properties.
5. Click **Create**.

<figure class="gt-shot gt-shot--narrow" markdown="span">
  ![The right pane of the removed vertex vadas, with a red note that says when it was removed, and by whom, and the buttons Create it again and Copy as JSON.](../assets/shots/edit-removed-light.webp#only-light){ loading=lazy }
  ![The right pane of the removed vertex vadas, with a red note that says when it was removed, and by whom, and the buttons Create it again and Copy as JSON.](../assets/shots/edit-removed-dark.webp#only-dark){ loading=lazy }
  <figcaption>A removed vertex in the right pane.</figcaption>
</figure>

The new vertex has the same label and properties, and a new id. Its edges do not come
back. Draw them again: the line in the history says how many there were, and the
vertex's neighbours are often still on the canvas.

!!! warning "Save the history before you reload"
    The history lives in the page. A reload empties it, and with it what you could bring
    back. Click **Save as file** to keep a copy, with each element before and after each
    change.

## Bring a deleted edge back

The history does not offer **Create it again…** for an edge. Click its line to see its
label and properties, then draw it again. See [Add vertices and edges](create.md).

## Related

- [What the history is](../explanation/history.md): what it keeps, and for how long.
- [Back up and restore a graph](backup.md): for a copy of the whole graph.
