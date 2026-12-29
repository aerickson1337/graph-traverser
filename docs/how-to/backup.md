---
description: Save a whole graph to a GraphSON file, load it into the same or another graph, replace a graph, and handle ids that are taken.
---

# Back up and restore a graph

Use this guide to keep a copy of a graph before a risky change, to move a graph to
another server, or to share a test case. The file is GraphSON 3, the format of
TinkerPop's own `g.io()`. So a file from the viewer loads into any TinkerPop graph, and
a file from `g.io()` loads into the viewer.

## Save the graph to a file

1. Click **Export** in the top bar. If it is not there, whoever runs the viewer has
   [hidden it](../reference/options.md#hidden-parts), or you may not edit in a viewer inside
   another program.
2. Read the dialog. It says what the file will hold.
3. Click **Export**.

<figure class="gt-shot gt-shot--half" markdown="span">
  ![The Export the graph dialog: Downloads all 1,047 vertices and 4,807 edges as a GraphSON 3 file. Import here, or TinkerPop's own g.io(), reads it back.](../assets/shots/backup-export-light.webp#only-light){ loading=lazy }
  ![The Export the graph dialog: Downloads all 1,047 vertices and 4,807 edges as a GraphSON 3 file. Import here, or TinkerPop's own g.io(), reads it back.](../assets/shots/backup-export-dark.webp#only-dark){ loading=lazy }
  <figcaption>The export always holds the whole graph.</figcaption>
</figure>

The browser downloads a file named like `graph-20261219-093000.json`. It holds the whole
graph, also the part that is not loaded when the graph is larger than the limit.

If some values have a Java type that the file has no form for, the dialog **Some values
cannot be exported** names their properties. Click **Export without them** to save
everything else, or **Cancel**.

## Add a file to the graph

1. Click **Import** in the top bar.
2. Choose the file.
3. Leave both checkboxes cleared.
4. Click **Import**.

The elements of the file are added to the graph, with the ids they have in the file. A
note says how many were added.

If one of the file's ids is already in the graph, nothing is imported, and the viewer
says that the ids are in use. Use the next section, or replace the graph.

## Add a file whose ids are taken

1. Click **Import**, and choose the file.
2. Select **Give everything new ids**.
3. Click **Import**.

The graph gives each new element an id. The edges still join the right vertices. Use
this too when the graph does not accept the kind of ids in the file.

## Replace the graph with a file

!!! warning "Export the graph first if you may want it back"
    This deletes everything in the graph before it imports the file.

1. Click **Import**, and choose the file.
2. Select **Delete the current graph first**.
3. Click **Import**.

If the import fails, the viewer puts the old graph back. While the import runs, other
users see the graph empty, or half full.

## Check the result

- The note after the import says **Imported 62 vertices and 114 edges**, with the
  numbers of your file.
- In the **Schema** tab, the counts of the labels are what you expect.

## If something goes wrong

| Message | Cause | Fix |
|---|---|---|
| **the ids in this graph are of type UUID, and the file has an id of type Long** (or other types) | The graph takes one kind of id only, and the file has another. | Select **Give everything new ids**. |
| **some vertex ids in the file are already in use** | The graph has elements with the file's ids. | Select **Give everything new ids**, or replace the graph. |
| **… is not valid GraphSON** | The file is not GraphSON 3, or it is damaged. | Export it again, with the viewer or `g.io()`. |
| The import failed and was undone | The database refused part of the file. | Read the rest of the message: it names the reason. Nothing was changed. |
| The replace is refused | The graph holds values that the viewer cannot read, so it could not put them back. | Back the graph up with `g.io()` on the server instead. |

Files can be up to 256 MiB.

## Related

- [File formats](../reference/files.md): what a GraphSON file holds.
- [Fill a graph with test data](test-data.md)
- [How saving works](../explanation/saving.md): how a failed import is undone.
