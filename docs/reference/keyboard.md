# Keyboard and mouse

Every key and pointer gesture that the viewer takes, grouped by where it works. For the
controls themselves, see [The screen](screen.md).

## Shortcuts

These keys work on the whole page, with these exceptions:

- They do nothing while a dialog is open.
- They do nothing while the cursor is in a text box, a list or another form field. Only
  ++escape++ works there: it leaves the field.
- They do nothing while ++ctrl++, ++cmd++ or ++alt++ is held.
- Letters are lowercase only. With ++shift++ or Caps Lock, a letter does nothing.

| Key | Does | Works when |
|---|---|---|
| ++slash++ | Puts the cursor in the search box. | Always |
| ++grave++ | Opens or closes the **Console**. If the bottom panels were folded, it opens them, and folds them again when the console closes. | The console is on. A read-only viewer has no console. |
| ++n++ | Opens the **New vertex** form in the right pane. | Graph and Table tabs. Not in a read-only viewer. |
| ++r++ | Reads the graph again now, as **↻** does. On a graph larger than the limit, it reads the loaded part. | Always |
| ++f++ | **Fit**: zooms the canvas so that every vertex on it shows. | Graph tab |
| ++a++ | **Arrange**: lays the graph out again. | Graph tab |
| ++e++ | **Expand**: adds the neighbours of the selected vertex. | One vertex is selected, and the canvas shows part of the loaded graph or the graph is larger than the limit. |
| ++c++ | **Connect**: starts a new edge at the selected vertex. The next vertex you click is its other end. Opens the Graph tab. | One vertex is selected. Not in a read-only viewer. |
| ++b++ | **Back**: shows what the canvas showed before the last step, such as Focus, **Expand**, **Hide** or **Reset**. | Graph tab |
| ++s++ | **Reset**: undoes what you narrowed, hid or added, and shows the whole graph or what the [view](views.md) gives. | Graph tab, while there is something to undo |
| ++l++ | **Share**: copies a [link](links.md#share-what-is-on-the-canvas) to what is on the canvas. | Graph tab |
| ++delete++ or ++backspace++ | Deletes what is selected, after a confirmation. | Something is selected. Not in a read-only viewer. |
| ++escape++ | In a field: leaves the field. Elsewhere: cancels the form for a new vertex or edge. With no form open, it clears the selection. | Always |

The tooltips of some buttons name their key, such as "Refresh now (r)" and
"Gremlin console (\`)".

## Search box

| Key | Does |
|---|---|
| ++down++ and ++up++ | Move through the hits. |
| ++enter++ | Chooses the highlighted hit. |
| ++shift+enter++ | Runs the first action at the foot of the list: **Show all in the graph**, or **List all in the table** in the Table tab. It does nothing while you draw an edge. |
| ++escape++ | Clears the box and leaves it. |

The syntax of a search is in [Search syntax](search.md).

## Console

In the query box:

| Key | Does |
|---|---|
| ++ctrl+enter++ or ++cmd+enter++ | Runs the query. |
| ++up++ with the cursor at the very start of the box | Puts the previous query in the box. |
| ++down++ with the cursor at the end of the box | Puts the next query in the box. |
| ++ctrl+space++ | Opens the suggestions. |
| ++escape++ | Leaves the box, when no suggestions are open. |

The suggestions also open as you type a letter, a digit, `_`, `.` or a quote. While the
list of suggestions is open:

| Key | Does |
|---|---|
| ++down++ and ++up++ | Move through the suggestions. The end of the list goes on at its start. |
| ++enter++ or ++tab++ | Takes the highlighted suggestion. |
| ++escape++ | Closes the list. The cursor stays in the box. |
| ++left++, ++right++, ++home++ or ++end++ | Closes the list and moves the cursor as usual. |

A click on a suggestion also takes it.

## Forms and dialogs

| Where | Key | Does |
|---|---|---|
| The **Label** field of the **New vertex** or **New edge** form | ++enter++ | Creates the element, as **Create** does. |
| Any dialog | ++escape++ | Closes the dialog without any change, as **Cancel** does. |
| A confirmation, such as **Delete** or **Overwrite** | ++enter++ | Activates **Cancel**, which has the focus when the dialog opens. |

## Table tab

| Key | Does |
|---|---|
| ++tab++ | Moves the focus from row to row. |
| ++enter++ on a row | Selects the row. The right pane shows its element. |
| ++enter++ on a column header | Sorts by that column. Again, it reverses the order. |

## Splitters

A splitter takes the focus with ++tab++. Each key press moves it by 20 pixels.

| Splitter | Key | Does |
|---|---|---|
| **Height of the bottom panels** | ++up++ | Makes the bottom panels taller. |
| | ++down++ | Makes the bottom panels lower. |
| **Width of the pane**, in the Schema tab | ++left++ | Makes the pane wider. |
| | ++right++ | Makes the pane narrower. |

## Mouse on the canvas

| Gesture | Does |
|---|---|
| Click a vertex or an edge | Selects it. The right pane shows it. What is not joined to it fades. |
| ++shift++ and click | Adds an element to the selection. |
| ++shift++ and drag on the background | Draws a box. The vertices and edges in it are selected. |
| Click the background | Clears the selection. |
| Double-click a vertex | **Focus**: shows only the vertex and its neighbours. On a graph larger than the limit, it loads the neighbours first. |
| Double-click the background | Opens the **New vertex** form. The new vertex goes where you double-clicked. Not in a read-only viewer. |
| Double-click an edge | Nothing. |
| Drag the background | Pans. |
| Mouse wheel | Zooms, from 0.05 to 4 times the normal size. |
| Drag a vertex | Moves it. This does not pin it: **Arrange** and **Auto-arrange** can move it again. |
| Point at a vertex or an edge | Shows its caption, or the label of the edge, even where the canvas hides it. |

## Mouse on the connect handle

The connect handle is the small circle to the right of the selected vertex. It shows
when exactly one vertex is selected, and not in a read-only viewer.

| Gesture | Does |
|---|---|
| Drag the handle to a vertex, and release | Opens the **New edge** form, from the selected vertex to that vertex. The release must be on the vertex or within 12 pixels of it. |
| Drag the handle, and release away from any vertex | Cancels the new edge. |
| Click the handle, then click a vertex | Does the same as a drag. ++c++ does the same as the click on the handle. |
| Choose a vertex in the search, after the handle or ++c++ | Makes that vertex the other end. |

A drag starts when the pointer moves more than 5 pixels from where it pressed the handle.
While you pick the other end, a dashed line follows the pointer. Clicks then do not
change the selection, vertices cannot be dragged, and double-clicks do nothing.
++escape++ cancels.

## Touch

The viewer changes some sizes when the main pointer is coarse, such as a finger:

| What | Mouse | Touch |
|---|---|---|
| Size of the connect handle | 24 pixels | 44 pixels |
| Space between a vertex and its handle | 13 pixels | 24 pixels |
| Movement that starts a drag of the handle | 5 pixels | 12 pixels |

A double tap does what a double-click does. Two fingers zoom the canvas.

## Mouse elsewhere

| Where | Gesture | Does |
|---|---|---|
| Schema map | Click a vertex label | Shows what is known about the label in the pane. The rest of the map fades. |
| Schema map | Click an edge | Shows that edge label in the pane. |
| Schema map | Click the background | Shows all labels in the pane again. |
| Table | Click a row | Selects it. |
| Table | Click a column header | Sorts by that column. A second click reverses the order. |
| History strip | Click a column of the strip | Chooses the newest change in that column. |
| History list | Click an entry | Selects its element. For a removed element, the right pane shows how it was last seen. |
| Splitters | Drag | Changes the height of the bottom panels, or the width of the schema pane. |
| Edges of the side panes | Click | Folds or opens the pane. In the Table tab, the edge of the right pane clears the selection. |
| **Generate test data** dialog | Drop a file anywhere on the dialog, or paste JSON | Reads it as a schema file. |

## Related

- [The screen](screen.md)
- [Search syntax](search.md)
- [Limits and timings](limits.md)
- [Find vertices and edges](../how-to/find.md)
- [Follow a vertex's connections](../how-to/neighborhood.md)
- [Run Gremlin in the console](../how-to/console.md)
