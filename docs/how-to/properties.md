---
description: Change a property's value or type, add and remove properties, store several values under one name, and write lists, sets, maps and dates.
---

# Edit properties and their types

Use this guide to change the properties of a vertex or an edge. Every property has a
value and a type, and the viewer keeps the type that the database has. A change is
written only when you click **Save**.

## Change a value

1. Select the element. Its properties are in the right pane.
2. Change the value in its field.
3. Click **Save** at the bottom of the pane.

As soon as you change something, **Discard** and **Save** appear. Click **Discard** to
forget your changes.

Each field is checked against its type when you leave it, and again when you click
**Save**. A wrong value gets a message under its field, for example **Whole numbers only**
for an `int`. Nothing is written until every field is valid.

## Change a type

1. Open the type menu next to the property's name, such as `string`.
2. Choose the new type, such as `double`.
3. Check that the value suits the new type.
4. Click **Save**.

A change of type is an edit, even when the text stays the same: `"19.50"` as a `string`
and `19.50` as a `double` are different values in the database.

The menu offers `string`, `int`, `long`, `double`, `bool`, `date`, `uuid`, `list`,
`set`, `map`, `float`, `short`, `byte`, `bigint`, `bigdecimal` and `bytes`.
[Property types](../reference/types.md) says how to type each one.

## Add a property

1. Click **+ Add property** under the properties.
2. Type the name. The field suggests the names that elements with this label have.
3. Choose the type, if it is not the one you want. A known name brings its usual type.
4. Type the value.
5. Click **Save**.

## Remove a property

1. Click **×** at the right of the property.
2. Click **Save**.

## Write a list, a set or a map

Type the value as JSON:

| Type | Example |
|---|---|
| `list` | `["go", "java"]` |
| `set` | `["red", "green"]`. Each item only once. |
| `map` | `{"lang": "go", "since": 2019}` |

JSON knows fewer types than Gremlin. So when you edit a list or a map that is already
there, each item keeps the type it had, or the type of the items next to it. Only a new
item with nothing to go by gets a guessed type: a whole number becomes an `int`, or a
`long` when it is too large for one, and a fraction becomes a `double`.

## Write a date

Choose the type `date`, and type the date in UTC. All of these work:

- `2026-01-31`
- `2026-01-31 09:30`
- `2026-01-31T09:30:00Z`

The viewer always shows a date in full, in UTC, such as `2026-01-31T09:30:00.000Z`.

## Store several values under one name

A vertex property can hold more than one value. To add one, add a property with the same
name again. The vertex then shows one row for each value.

<figure class="gt-shot gt-shot--narrow" markdown="span">
  ![Josh's properties after a save: born as a date, languages as a list with go and java, and two rows called nickname, with jj and joshua.](../assets/shots/props-saved-light.webp#only-light){ loading=lazy }
  ![Josh's properties after a save: born as a date, languages as a list with go and java, and two rows called nickname, with jj and joshua.](../assets/shots/props-saved-dark.webp#only-dark){ loading=lazy }
  <figcaption>Two values under <code>nickname</code>, and one <code>list</code> value under <code>languages</code>. These are not the same thing.</figcaption>
</figure>

Two rows with the same name are two values of one property, with `list` cardinality. A
`list` type is one value that holds a list. Choose the one your application reads.
[Gremlin types in a browser](../explanation/types.md) explains the difference.

An edge holds one value per name. Two rows with the same name on an edge give the
message **An edge can hold only one value per property name.**

## Leave an edit for later

You can select other elements while an edit is not saved. With nothing selected, the
right pane lists them under **Unsaved edits**. The browser asks before you close or
reload a page with unsaved edits, because they are lost then.

If the element changes in the database while you edit it, the right pane says so. See
[Save over someone else's change](conflicts.md).

## Values you cannot edit

Some values show the note **A type that the viewer can only show, as text. Saving
leaves it as it is.** These are Java types that the Gremlin driver cannot read, such as
`Instant` or an enum. You can save the element's other properties. The viewer does not
touch that one.

## Related

- [Property types](../reference/types.md): how to type each type, and its checks.
- [Gremlin types in a browser](../explanation/types.md)
- [Change a vertex's label](relabel.md)
