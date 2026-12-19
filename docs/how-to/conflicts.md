---
description: What to do when an element changes in the database while you edit it, and when the viewer asks before it overwrites.
---

# Save over someone else's change

Use this guide when the right pane says **Changed in the graph while you were editing**,
or when **Save** opens the dialog **Someone else changed this**. Both mean that another
person or program changed the element after you started your edit.

## Read what changed

While you edit, the viewer keeps reading the graph. When the element changes in the
database, a note appears above its properties:

<figure class="gt-shot gt-shot--narrow" markdown="span">
  ![Marko's properties while age is being edited to 31. A note says: Changed in the graph while you were editing: age is now 50. Saving writes only the properties you edited.](../assets/shots/conflict-drift-light.webp#only-light){ loading=lazy }
  ![Marko's properties while age is being edited to 31. A note says: Changed in the graph while you were editing: age is now 50. Saving writes only the properties you edited.](../assets/shots/conflict-drift-dark.webp#only-dark){ loading=lazy }
  <figcaption>Your edit says 31. The database now says 50.</figcaption>
</figure>

The note names each property that changed, and its new value.

## Decide

**Save** writes only the properties that you edited. A change to another property stays
as the other writer left it. So:

- If the other change is to a property you did not edit, click **Save**. Both changes
  are kept.
- If the other change is to a property you edited, decide which value is right.

## Keep your value

1. Click **Save**. The dialog **Someone else changed this** opens. It shows the value
   in the database now.
2. Click **Overwrite**.

<figure class="gt-shot gt-shot--half" markdown="span">
  ![A dialog titled Someone else changed this: Since you started editing, age is now 50. Overwrite that with your edit? Buttons Cancel and Overwrite.](../assets/shots/conflict-dialog-light.webp#only-light){ loading=lazy }
  ![A dialog titled Someone else changed this: Since you started editing, age is now 50. Overwrite that with your edit? Buttons Cancel and Overwrite.](../assets/shots/conflict-dialog-dark.webp#only-dark){ loading=lazy }
  <figcaption>The viewer asks before it writes over a value it did not show you.</figcaption>
</figure>

## Keep the other value

1. Click **Cancel** in the dialog. Your edit stays in the pane.
2. Click **Discard**. The pane shows the values in the database now.

## If something goes wrong

| Message | Cause | Fix |
|---|---|---|
| **someone else changed the graph at the same moment. Try again** | Another write reached the same element during your save, three times in a row. | Click **Save** again. |
| **It was deleted from the graph in the meantime, so there is nothing to save to.** | Another writer deleted the element. | Nothing to save. To bring it back, see [Delete, and bring a vertex back](delete-restore.md). |

## Related

- [How saving works](../explanation/saving.md): how the viewer finds a conflict, and what
  transactions change.
- [Watch your application write](watch-app.md)
