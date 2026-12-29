---
description: Every region of the viewer's screen and every control in it, with what it does.
---

# The screen

The viewer has one screen with four tabs: **Graph**, **Table**, **Schema** and **Views**. This
page names each region and each control. The numbers match the picture.

<figure class="gt-shot" markdown="span">
  ![The viewer's screen with eleven numbered markers: 1 the connection, 2 Live, 3 the search, 4 the views, 5 the actions, 6 the left pane, 7 the canvas tools, 8 the canvas, 9 the right pane, 10 the History, 11 the Console.](../assets/shots/screen-map-light.webp#only-light){ width="1600" height="900" loading=lazy }
  ![The viewer's screen with eleven numbered markers: 1 the connection, 2 Live, 3 the search, 4 the views, 5 the actions, 6 the left pane, 7 the canvas tools, 8 the canvas, 9 the right pane, 10 the History, 11 the Console.](../assets/shots/screen-map-dark.webp#only-dark){ width="1600" height="900" loading=lazy }
  <figcaption>The Graph tab, with an order selected and both bottom panels open.</figcaption>
</figure>

## The top bar

| # | Control | What it does |
|---|---|---|
| 1 | Connection | The Gremlin address, without `ws://` and `/gremlin`, after the traversal source when it is not `g`. A green dot means connected. A hollow red ring means the database cannot be reached. **read-only** follows it on a read-only viewer. When the address is [hidden](options.md#hidden-parts), the name of the viewer is here. |
| | Name and logo | Those of your site, when the viewer [has them](../how-to/colors.md#name). They come before the address. |
| 2 | **Live** | Reads the graph again every few seconds, and shows changes. On by default. |
| | **↻** | Reads the graph once now. Key: ++r++. On a read-only viewer, shown only while **Live** is off. |
| 3 | Search | Finds vertices and edges in the whole graph. Key: ++slash++. See [Search syntax](search.md). |
| 4 | **Graph**, **Table**, **Schema**, **Views** | The tabs. **Views** is not shown when the console is off, since nobody can then make one. The current one is filled with the accent colour. |
| 5 | **Console** | Opens or closes the Gremlin console. Key: ++grave++. Not shown when the console is off. |
| | **Import** | Loads a GraphSON file into the graph. Shown only to users who may import. |
| | **Export** | Downloads the whole graph as a GraphSON file. Not shown when it is [hidden](options.md#hidden-parts). |
| | **◐** | Switches between the light and the dark theme. Not shown when the viewer has [only one](../how-to/colors.md). |

A red banner under the top bar appears when the database cannot be reached. It says
**Cannot read the graph at** and the address, and the viewer tries again every few
seconds.

## The left pane: labels and layout

Marker 6. Shown in the Graph tab. **‹** on its edge folds it to a narrow strip.

| Part | What it holds |
|---|---|
| **Vertices**, **Edges** | Each label, with a checkbox to show or hide it, its colour and shape, and its count. A vertex label also has a menu of what to write under its vertices: **auto**, `(label)`, `(id)`, or one of its properties. |
| **Saved searches** | Searches you saved, with their counts. Click one to show its matches. **×** forgets it. Shown when there is one. |
| **Mixed types** | Properties stored with more than one type, such as **⚠ order.total double on 37, string on 3**. Click one to select the elements with the less common type. Shown when there is one. |
| **Layout** | **Arrange as**: **Spread** keeps what is joined close together. **Rings** has the selected vertex in the middle, what it is joined to around it, and so on. **Auto-arrange**: arrange again when elements come or go. **Hide unconnected**: hide vertices without a visible edge. **Labels**: which vertices show a caption: **Auto**, **All** or **On hover**. |

## The canvas

Marker 8. The drawing of the graph in the Graph tab.

- Each vertex label has a colour and a shape. Each edge is an arrow from its start to its
  end.
- A selected vertex has a dark border. Its edges are drawn dark, and what is not joined
  to it fades.
- An added element glows green for a few seconds. A changed one glows blue.
- A number after a caption, such as **+4**, counts the neighbours that the canvas does
  not show.
- The small circle next to a selected vertex is the connect handle: drag it to another
  vertex to draw an edge.

Notes above the canvas say when it shows only part of the graph, and why.

### The canvas tools

Marker 7. Each tool shows its key.

| Tool | Key | What it does |
|---|---|---|
| **Expand** | ++e++ | Adds the neighbours of the selected vertex. |
| **Connect** | ++c++ | Starts an edge from the selected vertex. |
| **Arrange** | ++a++ | Lays out the canvas again. With **Rings**, the selected vertex goes to the middle. |
| **Fit** | ++f++ | Fits everything into the canvas. |
| **Back** | ++b++ | Shows what the canvas showed before, one step at a time. |
| **Reset** | ++s++ | Undoes what you narrowed, hid or added. The canvas shows the whole graph again, or what the open view gives. |
| **Share** | ++l++ | Copies a link that shows someone else what is on the canvas. See [Links](links.md#share-what-is-on-the-canvas). |

### The view bar

Above the canvas and the table, while there is more than the whole graph to choose from:
the viewer [offers views](../how-to/views.md), or you saved one.

| Part | What it does |
|---|---|
| **View** | The [view](views.md) that is open. The menu lists those of the viewer, then those **Saved in this browser**, then **New view…**. |
| **?** | Says what the view starts from, how far back it looks, and which edges it follows. For a view of your own, **Edit** opens it in the Views tab. |
| **1 day**, **7 days**, … | How far back the view looks. Shown for a view with a time. |
| The count | How many vertices the view gives. **Full: goes back to** and a time mean that the vertex limit left out what is older. |

## The right pane

Marker 9. What is selected. **›** on its edge folds it.

| Selection | The pane shows |
|---|---|
| Nothing | **New vertex**, any **Unsaved edits**, and a short help with the main keys. |
| One vertex or edge | Its label, its id with its type and **Copy**, its actions, its **Properties**, and its own **History**. A vertex also lists its **Edges** by label and direction. An edge shows **from** and **to**. |
| Several elements | Their number, **Show only these**, **Hide**, **Copy as JSON**, **Delete**, and a list of them. |
| A form | **New vertex** or **New edge**, with **Cancel** and **Create**. |
| A removed element, from the history | How it was last seen, **Create it again…** for a vertex, and **Copy as JSON**. |

The actions of one element are **Focus** (in other tabs, **View in graph**),
**Expand**, **Hide**, **Connect**, **Duplicate**, **Copy as JSON**, **Copy link** and
**Delete**. A user who may not edit sees **Focus**, **Expand** where it applies, **Hide**,
**Copy as JSON** and **Copy link**. The link opens the viewer at this element. See
[Links](links.md).

While a property is edited, **Discard** and **Save** stay at the bottom of the pane.

On a read-only viewer the pane is there only while something is selected, and lists the
properties as text.

## The bottom panels

Click **History** to open or close both panels. Drag the line above them to change their
height.

### History

Marker 10.

| Part | What it does |
|---|---|
| The head line | The last change, and the counts of added, changed and removed elements. Shown also when the panel is closed. |
| **‹**, **›** | Steps to the older or the newer change. |
| **10 min**, **1 hour**, **All** | How far back the strip goes. |
| The strip | The changes over time: added and changed above the line, removed below it. Stripes mark times when the page was not watching. |
| **Only what is selected** | Lists only the changes of the selection. |
| **Save as file** | Downloads the history as JSON. |
| **Clear** | Empties the history. |
| The list | The changes, newest first, with the time, a sign, the element, what changed, and **you** for your own changes. Click one to select its element. |

### Console

Marker 11. Not shown when the console is off.

| Part | What it does |
|---|---|
| **Queries** | Your last 12 queries, and examples. |
| The box | The Gremlin query. ++ctrl+enter++ runs it. ++ctrl+space++ suggests steps, labels and keys. |
| **Run** | Runs the query. |
| **Save as view** | Opens the Views tab with a new [view](views.md) that starts from the query. |
| The results | The number of results and the time, **Show as JSON** or **Show as rows**, **Show … on the graph** when there are vertices, and the results. |

## The Table tab

| Part | What it does |
|---|---|
| The labels on the left | One button for each label, with its count, or its matches when a filter is set. |
| **Filter rows, as in the search** | Keeps the rows that match. |
| The count | How many rows match, and **First 1,000 of** when there are more. |
| **New** and the label | Opens a **New vertex** form with this label. |
| **Columns** | Shows or hides each column, and the counts **edges in** and **edges out**. |
| **Export CSV** | Downloads the rows and columns as CSV. |
| The headers | Sort by that column. Click again to reverse. |

## The Schema tab

| Part | What it does |
|---|---|
| The map | One vertex for each vertex label, with its count, and one edge for each connection. Click a label to look at it. **Fit** fits the map. |
| **Export schema** | Downloads the schema: labels, properties, types, connections and counts, without values. |
| **Generate test data…** | Opens the dialog that makes up data for a schema. Shown only to users who may generate. |
| The overview | The vertex labels and the edge labels with their counts, **⚠** on labels with mixed types, and the **Connections**. |
| One label | Its properties with their types and how many elements have them, and its edges in and out. **Open in table** shows its rows. |

On a graph with no elements, the Schema tab offers **Generate test data…** and
**Import a file…** instead.

## The Views tab

The list on the left has the [views](views.md) that the viewer offers, **For everyone**, and
those **Saved in this browser**. **open** marks the one that the other tabs show.

| Part | What it does |
|---|---|
| **New view** | Starts a new view. |
| **Open** | Opens the view on the canvas. |
| **Make a copy** | Starts a new view that is the same. |
| **Copy as JSON** | Copies the view as the [views file](views.md#the-file) has it. |
| **Delete** | Deletes a view that is saved in this browser. |
| **Start from** | A label, and one value that a property must have. The list has up to 500 values. With more, it is a box that searches the graph while you type. |
| **Edges** | The edges to follow from there: all, none, or some labels, in both directions. |
| **Edit as Gremlin** | Shows **Start from** or **Edges** as a traversal, to change by hand. |
| **Time** | The property that says when, from those that the viewer found. |
| **How far back** | The lengths to choose from while the view is open. |
| **Preview** | Reads what the view gives, and says how much that is. Nothing is saved. |
| **Save and open** | Saves the view in this browser, and opens it on the canvas. |

## On a narrow screen

On a window of 900 pixels or less:

- The right pane is below the canvas while something is selected. **×** closes it. For who
  may edit, **New vertex** stays there.
- **Labels**, among the canvas tools, opens the left pane in the same place.

On a phone, also:

- The tabs are a menu.
- **⋯** shows **Live**, **History**, **Console**, **Import**, **Export** and **◐**.
- The canvas tools are at the bottom, and only those that can be used are there.
- With the phone on its side, the pane is next to the canvas.

## What the browser remembers

The browser keeps these settings between visits. Viewers under different paths of one
address, such as `/northwind/` and `/shop/`, keep their own, apart from the theme:

- the theme, and whether **Live** is on;
- which side panes are folded, the height of the bottom panels, and how far back the
  history strip goes;
- the colour and shape of each label, and the captions you chose;
- the **Layout** settings;
- where each vertex was, so the graph is there at once, as you left it. The browser keeps
  a hash of each vertex's id and label, not the id or the label;
- the views you saved, and which view was open;
- the saved searches, and the last 100 queries of the console;
- the hidden columns of each table.

It does not keep the history, the selection, hidden labels, or what the canvas shows.
Those start again with each page.

## Related

- [Keyboard and mouse](keyboard.md)
- [Explore your first graph](../tutorials/first-look.md): a tour of the screen, step by
  step.
