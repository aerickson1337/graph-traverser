---
description: Add a vertex, an edge between two vertices, or a copy of a vertex, with their properties and, if you need it, your own id.
---

# Add vertices and edges

Use this guide to add elements by hand, for example to try a query on a known case, or
to repair data. Each element is written to the database when you click **Create**.

!!! note "Not on a read-only viewer"
    A viewer started with `-read-only`, or a user whom a `Policy` does not allow to
    edit, does not show these controls.

## Add a vertex

1. Open a **New vertex** form in one of these ways:
    - Press ++n++.
    - Click **New vertex** in the right pane, when nothing is selected.
    - Double-click the canvas where the vertex should go.
    - In the **Table** view, click **New** and the label, such as **New order**.
2. Type the label in **Label**. The form suggests the labels the graph has.
3. Type the values of the properties you need.
4. Click **Create**, or press ++enter++ in **Label**.

The form offers the properties that other vertices with this label have, with their
usual types. These rows have a dashed frame and say **not set**. A row you do not touch
is left out.

<figure class="gt-shot gt-shot--narrow" markdown="span">
  ![The New vertex form with the label person, an age of 36 as int and a name of ada as string.](../assets/shots/edit-new-vertex-light.webp#only-light){ loading=lazy }
  ![The New vertex form with the label person, an age of 36 as int and a name of ada as string.](../assets/shots/edit-new-vertex-dark.webp#only-dark){ loading=lazy }
  <figcaption>A new <code>person</code>, with the two properties that other people have.</figcaption>
</figure>

To add a property that is not suggested, click **+ Add property**. See
[Edit properties and their types](properties.md) for each type.

## Choose the id yourself

By default the graph picks the id. To set it:

1. In the form, click **Choose the id yourself**.
2. Type the id in **Id**.
3. Choose its type in **Id type**: `string`, `long`, `int` or `uuid`.

Some graphs accept only some kinds of id. If the database refuses the id, the viewer
shows its message, and nothing is created.

## Add an edge

1. Select the vertex where the edge starts.
2. Draw the edge to the vertex where it ends, in one of these ways:
    - Drag the small circle next to the selected vertex onto the other vertex.
    - Click the circle, or press ++c++, then click the other vertex.
    - Press ++c++, then find the other vertex with ++slash++ and choose it.
3. Check **from** and **to** in the **New edge** form. Click **Swap direction** if the
   edge must go the other way.
4. Type the label. The form guesses it from the edges that already join vertices with
   these two labels.
5. Type the values of the properties. Give each name only once: on a new edge, the last
   row of a name wins.
6. Click **Create**.

<figure class="gt-shot gt-shot--half">
  <video class="only-light" src="../assets/clips/edit-connect-light.webm" poster="../../assets/clips/edit-connect-light.webp" preload="none" loop muted playsinline aria-label="A drag from the small circle next to the vertex josh to the vertex ripple opens the New edge form with the label created already filled in. A weight of 0.4 is typed and Create is clicked."></video>
  <video class="only-dark" src="../assets/clips/edit-connect-dark.webm" poster="../../assets/clips/edit-connect-dark.webp" preload="none" loop muted playsinline aria-label="A drag from the small circle next to the vertex josh to the vertex ripple opens the New edge form with the label created already filled in. A weight of 0.4 is typed and Create is clicked."></video>
  <figcaption>An edge from josh to ripple, drawn with the connect handle.</figcaption>
</figure>

Press ++escape++ to stop drawing an edge before you pick the second vertex.

## Add a copy of a vertex

1. Select the vertex.
2. Click **Duplicate** in the right pane.
3. Change what must differ, such as the label or a name.
4. Click **Create**.

The copy has the label and the properties of the original, and a new id. It has none of
the original's edges.

## If something goes wrong

| Problem | Cause | Fix |
|---|---|---|
| **Give it a label first.** | The **Label** field is empty. | Type a label. |
| **An edge can hold only one value per property name.** | You saved an edge with two rows of the same name. | Remove one of them. |
| The database refuses the id | The graph accepts only another kind of id. | Choose another **Id type**, or leave the id empty. |
| **Not copied, because the viewer can only show values of this type: …** | **Duplicate** left out properties of a type that the viewer cannot write, such as a `java.time.Instant`. | Add them with Gremlin, if you need them. |

## Related

- [Edit properties and their types](properties.md)
- [Change a vertex's label](relabel.md): with **Duplicate**.
- [Change a graph and watch it happen](../tutorials/edit-and-watch.md): the tutorial.
