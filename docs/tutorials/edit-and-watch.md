---
description: Add a vertex and an edge, edit a typed property, see changes from elsewhere arrive live, then delete a vertex and bring it back.
---

# Change a graph and watch it happen

<span class="gt-level gt-level--2" title="Level: after the first tutorial"><i></i><i></i><i></i></span> About 20 minutes

In this tutorial we change a small graph from the viewer, and then from outside it, the
way your application would. You will add a person, connect them to a project, correct
someone's age, and watch each change arrive in the **History** as it happens. At the
end we delete a vertex by mistake, on purpose, and bring it back.

We use TinkerPop's "modern" graph: four people and the two programs they wrote, six
vertices in all. It is small enough to see every change.

<figure class="gt-shot">
  <video class="only-light" src="../assets/clips/watch-live-light.webm" poster="../../assets/clips/watch-live-light.webp" preload="none" loop muted playsinline aria-label="Nobody touches the viewer. Josh's vertex glows blue as his age changes, a new vertex grace glows green with a new edge to lop, and vadas disappears. Each change appears as a line in the History panel."></video>
  <video class="only-dark" src="../assets/clips/watch-live-dark.webm" poster="../../assets/clips/watch-live-dark.webp" preload="none" loop muted playsinline aria-label="Nobody touches the viewer. Josh's vertex glows blue as his age changes, a new vertex grace glows green with a new edge to lop, and vadas disappears. Each change appears as a line in the History panel."></video>
  <figcaption>Where we are going: another program writes to the graph, and the viewer shows each change as it comes, green for added, blue for changed, red in the history for removed.</figcaption>
</figure>

## Before you start

This tutorial uses the example graphs from [Explore your first graph](first-look.md).
If you stopped them, start them again from `examples/datasets`:

```sh
docker compose up -d
```

Everything you change here lives in memory. At the end, one command puts the graph back
as it was.

## 1. Open the modern graph

Open <http://localhost:8188>. Six vertices appear: `marko`, `vadas`, `josh` and
`peter` are people, blue circles. `lop` and `ripple` are software, orange squares.

Look at the bottom of the screen. If it shows only one line that starts with
**History**, click **History**. Two panels are then open: the **History** on the left
and the **Console** on the right. On a large window they are open from the start. The history says **Changes to the graph are
listed here as they are seen, with the old and the new value.** It starts empty: it
records only what changes while the page is open.

## 2. Add a person

Press ++n++. The right pane becomes a **New vertex** form.

The form guessed the label `person`, the most common one in the graph. It also offers
the two properties that other people have, `age` and `name`, with their usual types.
Their frames are dashed: they are suggestions, and they stay out of the new vertex
unless you fill them in.

1. Type `ada` in the `name` field.
2. Type `36` in the `age` field.

<figure class="gt-shot gt-shot--narrow" markdown="span">
  ![The New vertex form: label person, age 36 of type int, name ada of type string, and the buttons Cancel and Create.](../assets/shots/edit-new-vertex-light.webp#only-light){ loading=lazy }
  ![The New vertex form: label person, age 36 of type int, name ada of type string, and the buttons Cancel and Create.](../assets/shots/edit-new-vertex-dark.webp#only-dark){ loading=lazy }
  <figcaption>The form for a new vertex. <code>age</code> is an <code>int</code>, as on the other people.</figcaption>
</figure>

Click **Create**.

!!! success "Check"
    A new blue circle, `ada`, appears on the canvas, selected. The history has its first
    line: <span class="gt-sign gt-sign--added">+</span> **ada added**, tagged **you**.

<figure class="gt-shot" markdown="span">
  ![The modern graph with a new vertex ada, selected, glowing green for a moment. The History below lists ada added, tagged you. The Console is open next to it.](../assets/shots/edit-created-light.webp#only-light){ width="1280" height="900" loading=lazy }
  ![The modern graph with a new vertex ada, selected, glowing green for a moment. The History below lists ada added, tagged you. The Console is open next to it.](../assets/shots/edit-created-dark.webp#only-dark){ width="1280" height="900" loading=lazy }
  <figcaption>A new vertex glows green for a few seconds, and the history records it.</figcaption>
</figure>

## 3. Connect ada to a project

Ada worked on `lop`. Let us draw that edge.

1. Click `ada` to select it, if it is not selected. A small circle appears to the right
   of it: the connect handle.
2. Press on the handle, and drag to `lop`. A dashed line follows the pointer.
3. Release over `lop`.

<figure class="gt-shot gt-shot--half">
  <video class="only-light" src="../assets/clips/edit-connect-light.webm" poster="../../assets/clips/edit-connect-light.webp" preload="none" loop muted playsinline aria-label="A vertex is selected, a drag from the small circle next to it draws a dashed line to another vertex, and the New edge form opens with the label created already filled in."></video>
  <video class="only-dark" src="../assets/clips/edit-connect-dark.webm" poster="../../assets/clips/edit-connect-dark.webp" preload="none" loop muted playsinline aria-label="A vertex is selected, a drag from the small circle next to it draws a dashed line to another vertex, and the New edge form opens with the label created already filled in."></video>
  <figcaption>Drawing an edge with the connect handle. Here from josh to ripple; you go from ada to lop.</figcaption>
</figure>

The **New edge** form opens, **from** `ada` **to** `lop`. The viewer guessed the label
`created`, because that is the label of the other edges from a person to software. It
also suggests their property, `weight`, a `double`.

Type `0.6` in the `weight` field, and click **Create**.

<figure class="gt-shot gt-shot--narrow" markdown="span">
  ![The New edge form: from ada to lop, a Swap direction link, label created, and weight 0.6 of type double.](../assets/shots/edit-new-edge-light.webp#only-light){ loading=lazy }
  ![The New edge form: from ada to lop, a Swap direction link, label created, and weight 0.6 of type double.](../assets/shots/edit-new-edge-dark.webp#only-dark){ loading=lazy }
  <figcaption>The edge form. <strong>Swap direction</strong> turns the arrow round before you create it.</figcaption>
</figure>

The history now has <span class="gt-sign gt-sign--added">+</span> **ada –created→ lop
added**.

## 4. Correct someone's age

Marko had a birthday. Click `marko`. The right pane shows his properties, and his `age`
is `29`.

Click in the `age` field, and change `29` to `30`. Two buttons appear at the bottom of
the pane: **Discard** and **Save**. Nothing is written until you click **Save**.

<figure class="gt-shot gt-shot--narrow" markdown="span">
  ![Marko's properties with age changed to 30, and the buttons Discard and Save at the bottom of the pane.](../assets/shots/edit-unsaved-light.webp#only-light){ loading=lazy }
  ![Marko's properties with age changed to 30, and the buttons Discard and Save at the bottom of the pane.](../assets/shots/edit-unsaved-dark.webp#only-dark){ loading=lazy }
  <figcaption>An unsaved edit. You can select other elements, and the edit waits for you.</figcaption>
</figure>

!!! tip "Try a wrong value"
    Type `thirty` instead, and press ++tab++. The field says **Whole numbers only**,
    because `age` is an `int`, and **Save** would not save it. The type menu next to the name
    lets you change the type, but here the number is right. Put back `30`.

Click **Save**. The history shows <span class="gt-sign gt-sign--changed">~</span>
**marko age: 29 → 30**, with the old and the new value.

## 5. Write to the graph from outside

So far, every change came from you. Your application writes to the graph too, and the
viewer shows those changes as well. The **Console** stands in for your application here:
what it runs goes to the Gremlin Server, as your application's queries do.

1. Click in the **Console** box.
2. Type this query, and press ++ctrl+enter++:

    ```groovy
    g.V().has('name', 'vadas').property('age', 28)
    ```

3. Replace the query with this one, and press ++ctrl+enter++ again:

    ```groovy
    g.addV('person').property('name', 'grace').property('age', 41)
    ```

Watch the canvas. `vadas` glows blue for a few seconds: he changed. A new vertex,
`grace`, glows green: she was added.

<figure class="gt-shot" markdown="span">
  ![The canvas with grace glowing green and vadas glowing blue, the History listing grace added and vadas age 27 to 28 without the you tag, and the Console with the last query and its result.](../assets/shots/edit-console-light.webp#only-light){ width="1280" height="900" loading=lazy }
  ![The canvas with grace glowing green and vadas glowing blue, the History listing grace added and vadas age 27 to 28 without the you tag, and the Console with the last query and its result.](../assets/shots/edit-console-dark.webp#only-dark){ width="1280" height="900" loading=lazy }
  <figcaption>Changes from the console. The history lists them without the <strong>you</strong> tag: the viewer saw them in the graph, as it would see your application's.</figcaption>
</figure>

The two new lines in the history have no **you** tag. The viewer did not make these
changes. It found them when it read the graph again. With **Live** on, at the top left,
it sees a change within about three seconds, whichever program made it.

## 6. Delete a vertex

Now a mistake. Click `vadas`, and press ++delete++.

<figure class="gt-shot gt-shot--half" markdown="span">
  ![A dialog: Delete "vadas"? This cannot be undone. 1 edge attached to it will go too. Buttons Cancel and Delete.](../assets/shots/edit-delete-light.webp#only-light){ loading=lazy }
  ![A dialog: Delete "vadas"? This cannot be undone. 1 edge attached to it will go too. Buttons Cancel and Delete.](../assets/shots/edit-delete-dark.webp#only-dark){ loading=lazy }
  <figcaption>The viewer counts the edges that go with a vertex before it asks.</figcaption>
</figure>

The dialog says that the `knows` edge from `marko` goes too. Click **Delete**.

`vadas` is gone from the canvas. The history keeps him.

<figure class="gt-shot" markdown="span">
  ![The History panel with six lines: vadas removed with 1 edge, grace added, vadas age 27 to 28, marko age 29 to 30, the edge from ada to lop added, and ada added.](../assets/shots/edit-history-light.webp#only-light){ loading=lazy }
  ![The History panel with six lines: vadas removed with 1 edge, grace added, vadas age 27 to 28, marko age 29 to 30, the edge from ada to lop added, and ada added.](../assets/shots/edit-history-dark.webp#only-dark){ loading=lazy }
  <figcaption>Everything that happened, newest first. The strip at the top draws the same changes over time.</figcaption>
</figure>

## 7. Bring the vertex back

Click the line <span class="gt-sign gt-sign--removed">−</span> **vadas removed, with 1
edge** in the history.

The right pane shows `vadas` as he was last seen, with a red note: **Removed at …, by
you. This is how it was last seen.** His properties are there, `age` 28 included.

<figure class="gt-shot gt-shot--narrow" markdown="span">
  ![The right pane for the removed vertex vadas: a red note that it was removed, the buttons Create it again and Copy as JSON, its properties age 28 and name vadas, and its own history.](../assets/shots/edit-removed-light.webp#only-light){ loading=lazy }
  ![The right pane for the removed vertex vadas: a red note that it was removed, the buttons Create it again and Copy as JSON, its properties age 28 and name vadas, and its own history.](../assets/shots/edit-removed-dark.webp#only-dark){ loading=lazy }
  <figcaption>A removed vertex, kept by the history.</figcaption>
</figure>

1. Click **Create it again…**. A **New vertex** form opens with his label and properties.
2. Click **Create**.

`vadas` is back, with a new id. His edge does not come back: the history keeps an
element's properties, not its edges. To finish the job, connect `marko` to `vadas` with
a `knows` edge, as you did in step 3.

## 8. Keep the history

The history lives in this browser tab. A reload empties it. To keep it, click **Save as
file** in the history panel. The browser downloads a JSON file with every change, and
the whole element before and after each one.

## What you learned

- ++n++ opens a form for a new vertex. It suggests the label and the properties that
  similar vertices have, with their types.
- The connect handle draws an edge. The viewer guesses its label from similar edges.
- An edit waits until you click **Save**. Each field checks its value against its type.
- The viewer shows changes from any program, not only its own. Your own are tagged
  **you**.
- The **History** keeps what changed and what was removed, and can bring back a removed
  vertex, without its edges.

To put the modern graph back as it shipped, run this in `examples/datasets`:

```sh
docker compose restart gremlin-server
```

## Next

- [Find and fix what your app wrote](debug-your-app.md): the next tutorial. Use the
  viewer to find wrong types, reversed edges and orphans in data from a buggy
  application.
- [Edit properties and their types](../how-to/properties.md): lists, sets, maps, dates
  and several values under one name.
- [Watch your application write](../how-to/watch-app.md): follow one element, and save
  what you saw.
- [What the history is](../explanation/history.md): why it is not a log of the database.
