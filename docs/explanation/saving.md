---
description: What a save writes, how the viewer notices that someone else changed the same property, and what it does and does not promise on graphs with and without transactions.
---

# How saving works

The viewer edits a graph that other programs write to at the same time: your
application, your tests, a colleague in another browser. This page explains what
happens when you click **Save** in that situation. It also covers deletes, labels and
imports, which follow the same ideas.

## A save writes only what you edited

When you change the first property of an element, the viewer starts a *draft*. The
draft remembers two things: the properties as they were when you started, the *base*,
and the properties as you want them now.

When you click **Save**, both go to the viewer. For each property name, it compares the
two. Names where the base and your version are the same are left out. They are never
written.

This matters on a graph that others write to. Say you open `order 1031` and change its
`status` from `paid` to `on-hold`. Meanwhile, your application updates the order's
`total`. Your save writes `status`, and only `status`. The application's new `total`
stays.

A tool that wrote the whole element would have put back the `total` it read when you
started, and undone the application's write without a word.

The right pane also tells you when the element changes under your draft:
**Changed in the graph while you were editing: total is now 21.** followed by
**Saving writes only the properties you edited.**

## When someone changed the same property

Now say the application changed `status` too, to `shipped`, while you were editing it.

Before it writes, the viewer reads the element as it is now. For each property you
edited, it compares the value now with your base. If they differ, someone else changed
that property since you started. The viewer does not write. It answers with status 409,
and the page asks:

> **Someone else changed this**
>
> Since you started editing, status is now shipped. Overwrite that with your edit?

**Cancel** keeps your draft, so you can look at the new value first. **Overwrite**
sends the save again, with the instruction to write even so. It still writes only the
properties you edited.

The comparison includes the type. A `total` that went from the text `19.50` to the
number `19.5` counts as changed.

## Between the check and the write

The check above is a read, and the write comes after it. Another program can write in
between. So the write itself carries the check, inside the same traversal.

- **On a vertex**, each property value has an id of its own, and a value that is written
  again gets a new id. The traversal first checks that each property you edited still
  has the same number of values, with the same ids, as the viewer read a moment before.
  Only then does it drop the old values and add the new ones.
- **On an edge**, properties have no ids. The traversal checks that each edited property
  still has the value that was read, with `has(key, value)`. For a property that was not
  there, it checks that it still is not.

If the check fails, the traversal writes nothing. The viewer then reads the element
again, and checks your edit against what the other program wrote. Usually that ends in
the question above. If the element keeps changing under the save, the viewer gives up
after three tries, with **someone else changed the graph at the same moment. Try again**.
You get the same message when the database itself reports a collision.

Two kinds of value cannot be checked this way on an edge: a value of a type that the
viewer cannot read, and `NaN`, which equals nothing. For those, the check makes sure
only that the property is still there.

## Graphs with and without transactions

How far the guarded write can be trusted depends on the graph.

On a graph with transactions, such as TinkerTransactionGraph, one traversal is
committed or rejected as a whole. Nothing can come between its check and its write.

A plain TinkerGraph has no transactions. The check and the write sit in one traversal,
so the gap between them is short. It is not zero: another write can still slip in. A
plain TinkerGraph is not made for many writers at once in general. Under heavy
concurrent use, edges can end up attached on one side only. TinkerTransactionGraph does
not have that problem. If several people or programs edit a shared development graph,
use it.

The viewer finds out which kind it has by trying: it starts a transaction and counts
one vertex. If that works, the graph has transactions. It asks once for each
connection. Imports use the answer, as described below.

## A write is never repeated

Reads and writes fail differently, so the viewer treats them differently.

A read that fails is tried again: once on a fresh connection if the old one broke, and
a few times if the graph changed during the read. Reading twice does no harm.

A write is sent once. If the connection breaks while a write is under way, the viewer
cannot know whether the database made the change. Sending it again could make it twice:
two vertices instead of one, for example. So the viewer reports that it **cannot reach
the Gremlin server**, and leaves it to you to look. The same goes for a write that gets
no answer in time: the message says that a change that was under way may still be made.
The next reading of the graph, or the history, shows what happened.

## Deleting

Before it asks you to confirm a delete, the viewer counts how many edges will go with
the selected vertices. The dialog says so: **This cannot be undone. 3 edges attached to
it will go too.**

The delete itself runs as two traversals: one drops the selected edges, then one drops
the selected vertices. Dropping a vertex drops its edges as well. A delete is not
guarded like a save. It removes the elements as they are now, whatever someone changed
in them since you looked. The two traversals are not one transaction. A delete that
fails between them can leave the edges gone and the vertices still there.

There is no undo. The [history](history.md) keeps the removed elements as they were
last seen, and can create a removed vertex again, without its edges.

## Labels cannot change

TinkerPop has no step that changes the label of an element. The label is fixed when the
element is created. So the label in the right pane cannot be edited.

To give a vertex another label, use **Duplicate**. It opens a new-vertex form with the
same label and properties. Change the label there, and create it. Edges are not copied:
draw the ones you need, then delete the old vertex. See
[Change a vertex's label](../how-to/relabel.md).

## Importing: add or replace

An import writes many elements at once, so it has rules of its own about what happens
when it fails.

**Adding** is the default. Unless you choose **Give everything new ids**, the viewer
first checks that no id in the file is in use. If one is, the import stops before it
writes anything. Then:

- On a graph with transactions, the whole import is one transaction. It is written in
  full, or not at all.
- On a graph without transactions, a failure leaves part of the file behind. The viewer
  then deletes the vertices it added, and their edges with them. The message says **the
  import failed and was undone**. If even that cleanup fails, the message says that part
  of the import may still be in the graph.

**Replacing**, with **Delete the current graph first**, works in three steps:

1. The viewer reads the whole current graph into its memory.
2. It deletes the graph. This is a step of its own, because TinkerTransactionGraph
   refuses to delete an id and add it again in the same transaction.
3. It imports the file.

If the import fails, the viewer deletes what it wrote, and writes the old graph back from
its memory, with the old ids. The message says **the previous graph was put back**.

Replacing has costs to know about. While it runs, other readers see an empty or half
filled graph. If the old graph is put back, it is the copy from step 1: whatever another
program wrote during the import is lost. And if the graph holds values of a type that
the viewer cannot read, the viewer refuses to replace it at all, because it could not
write those values back. Delete it yourself first, with `g.V().drop()` in the console.

Once an import has started, closing the browser tab does not stop it halfway.

## Related

- [Change a graph and watch it happen](../tutorials/edit-and-watch.md): edit, save and
  delete in a tutorial.
- [Edit properties and their types](../how-to/properties.md): every kind of edit.
- [Save over someone else's change](../how-to/conflicts.md): what to do with the
  **Someone else changed this** question.
- [Delete, and bring a vertex back](../how-to/delete-restore.md): deletes and
  the history.
- [Change a vertex's label](../how-to/relabel.md): **Duplicate**, step by step.
- [Back up and restore a graph](../how-to/backup.md): export and import.
- [Compatibility](../reference/compatibility.md): the graphs the viewer is tested with.
- [Gremlin types in a browser](types.md): why a change of type is an edit.
