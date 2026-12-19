---
description: Give a vertex another label by making a copy with the new label, joining it to the same vertices, and deleting the original.
---

# Change a vertex's label

TinkerPop does not let a label change once an element exists, so the right pane shows a
label but has no field for it. To give a vertex another label, make a copy with the new
label, and replace the original with it. Use this guide for a few vertices. For many, use
a Gremlin script.

## Before you start

- Note the vertex's edges. The copy does not get them. Select the vertex and read
  **Edges** in the right pane.
- Check whether your application reads the vertex by its id. The copy gets a new id.

## Steps

1. Select the vertex.
2. Click **Duplicate** in the right pane. A **New vertex** form opens with its label and
   properties.
3. Replace the label in **Label** with the new label.
4. Click **Create**. The copy is selected.
5. Draw each edge of the original again, from or to the copy. See
   [Add vertices and edges](create.md).
6. Select the original vertex.
7. Press ++delete++, and confirm with **Delete**. Its edges go with it.

## Check the result

- Search for the vertex. Only the copy is found, with the new label.
- The copy's **Edges** in the right pane list the same groups as the original had.
- The **History** shows the copy added, its edges added, and the original removed with
  its edges.

## If something goes wrong

If you deleted the original before you noted its edges, the **History** still has the
vertex, but not its edges: its line says only how many there were. Look for its old
neighbours on the canvas, or in your application's data. See
[Delete, and bring a vertex back](delete-restore.md).

## Related

- [Add vertices and edges](create.md)
- [How saving works](../explanation/saving.md): what the viewer can and cannot change.
