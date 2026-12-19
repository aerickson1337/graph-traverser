---
description: List the elements of one label as rows, filter and sort them, choose columns, edit a row, and export the rows as CSV.
---

# List, sort and export rows

Use the **Table** view to compare values across many elements of one label: the most
expensive products, the orders without a date, the customers in one country. The canvas
is good at connections. The table is good at values.

## Open the table of a label

1. Click **Table** in the top bar.
2. On the left, click a label under **Vertices** or **Edges**.

The table has one row for each element with that label, and one column for each of its
property keys, from A to Z. The first column is the `id`. An edge also has a
**from → to** column. A cell with no value shows **–**.

The table shows at most 1,000 rows. The count above it says how many there are.

## Filter the rows

Type in **Filter rows, as in the search** above the table. The filter takes the same
syntax as the search box:

| Filter | Keeps |
|---|---|
| `berlin` | rows with "berlin" in any value |
| `shipCountry:=Germany` | rows whose `shipCountry` is exactly Germany |
| `freight:>100` | rows whose `freight` is more than 100 |
| `shipCountry:=Germany freight:>100` | rows that match both |

The labels on the left show how many of their rows match, such as **32 of 830**. A
label with no match is greyed out.

<figure class="gt-shot" markdown="span">
  ![The Table view of order, filtered by shipCountry:=Germany freight:>100. The count says 32 of 830 rows. The Columns menu is open, with a checkbox for each property and for edges in and edges out.](../assets/shots/table-filter-light.webp#only-light){ width="1280" height="800" loading=lazy }
  ![The Table view of order, filtered by shipCountry:=Germany freight:>100. The count says 32 of 830 rows. The Columns menu is open, with a checkbox for each property and for edges in and edges out.](../assets/shots/table-filter-dark.webp#only-dark){ width="1280" height="800" loading=lazy }
  <figcaption>A filter with two terms, and the <strong>Columns</strong> menu.</figcaption>
</figure>

## Sort the rows

Click a column header to sort by it. Click it again to reverse the order. Numbers sort
as numbers, and empty cells go last.

## Choose the columns

1. Click **Columns**.
2. Clear the checkbox of each column to hide. Select **edges in** or **edges out** to
   count each row's edges.

The browser remembers the columns of each label.

## Edit a row

Click a row, or move to it with ++tab++ and press ++enter++. The right pane opens with
the element, as on the canvas. Edit it there, and click **Save**.

To add a vertex with the label of the table, click **New** followed by the label, such
as **New order**.

## Export the rows as CSV

Click **Export CSV**. The browser downloads a file named after the label, such as
`order.csv`. It holds the columns that the table shows, and every row that matches the
filter, in the table's order. That includes the rows after the first 1,000.

## If something goes wrong

| Problem | Cause | Fix |
|---|---|---|
| The count says **First 1,000 of** … | The table shows at most 1,000 rows. | Filter the rows, or export them: the CSV has them all. |
| The count ends with **among the loaded part of the graph** | The graph is larger than the limit. | See [Work with a graph larger than the limit](large-graphs.md). |
| A column is missing | You hid it, or no element of this label has that key. | Click **Columns**. |

## Related

- [Search syntax](../reference/search.md): the filter's rules.
- [Edit properties and their types](properties.md)
- [File formats](../reference/files.md): the CSV in detail.
