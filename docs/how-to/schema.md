---
description: Use the Schema view to see which labels exist, how they connect, which properties they have, and which properties have mixed types.
---

# See the shape of your data

Use the **Schema** view to check what your graph holds without reading its elements:
which labels exist, how many of each, which properties they carry with which types, and
which labels connect to which. It is the fastest way to spot data that an application
wrote wrongly.

## Open the Schema view

Click **Schema** in the top bar.

The map on the left draws one vertex for each vertex label, with its count, and one edge
for each kind of connection. The pane on the right lists the labels and the
connections.

<figure class="gt-shot" markdown="span">
  ![The Schema view of Northwind: a map of seven labels, such as order, product and customer, joined by edges such as contains and placed. The pane on the right lists 7 vertex labels and 7 edge labels with counts, and the connections between them.](../assets/shots/schema-northwind-light.webp#only-light){ width="1280" height="800" loading=lazy }
  ![The Schema view of Northwind: a map of seven labels, such as order, product and customer, joined by edges such as contains and placed. The pane on the right lists 7 vertex labels and 7 edge labels with counts, and the connections between them.](../assets/shots/schema-northwind-dark.webp#only-dark){ width="1280" height="800" loading=lazy }
  <figcaption>Northwind, as labels instead of elements.</figcaption>
</figure>

## Look at one label

Click a label on the map, or in the list on the right. The pane shows:

- the label's count, and **Open in table**, which opens the **Table** view at that
  label;
- **Properties**: each key, its types with how many elements use each, and whether all
  elements have it (**on all**) or only some (**on 61 of 77**);
- the connections in and out of a vertex label, or the labels that an edge label joins.

<figure class="gt-shot gt-shot--narrow" markdown="span">
  ![The product label: 77 elements, and its properties discontinued bool, name string, quantityPerUnit string, reorderLevel int, unitPrice bigdecimal and others, each on all. Below, its edges in and out.](../assets/shots/schema-label-light.webp#only-light){ loading=lazy }
  ![The product label: 77 elements, and its properties discontinued bool, name string, quantityPerUnit string, reorderLevel int, unitPrice bigdecimal and others, each on all. Below, its edges in and out.](../assets/shots/schema-label-dark.webp#only-dark){ loading=lazy }
  <figcaption>What the graph knows about <code>product</code>.</figcaption>
</figure>

Click **‹ All labels**, or the background of the map, to go back to the overview.

## Find properties with mixed types

A property stored with more than one type is often a bug in the program that wrote it:
a number written once as text, a date written as a string.

- In the Schema view, a label with mixed types has a **⚠** in the list. Its property
  table says **⚠ mixed types**, with each type and its count.
- In the Graph view, the left pane lists them under **Mixed types**, such as
  **⚠ order.total double on 37, string on 3**. Click it to select the elements with the
  less common type.

[Find and fix what your app wrote](../tutorials/debug-your-app.md) fixes such a
property from start to end.

## Find connections that should not exist

Read the **Connections** table. Each row is one kind of edge between two labels, with
its count. A row that your data model does not allow, such as `order placed →
customer` next to `customer placed → order`, points at edges that were drawn the wrong
way.

## Know how exact it is

The counts of labels and connections are exact. On a large graph, the property details
come from the first elements of each label, as many as the viewer's limit. The pane then
says **Counts are exact. Property details come from the first 2,000 elements of each
label.** A rare type or key can be missing from the details.

## Related

- [Fill a graph with test data](test-data.md): **Export schema** and **Generate test
  data…** are in this view.
- [Gremlin types in a browser](../explanation/types.md): why mixed types happen.
- [File formats](../reference/files.md): the schema file.
