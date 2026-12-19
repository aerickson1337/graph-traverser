---
description: Why the viewer carries a Gremlin type with every value, why a change of type is an edit, and what it does with values it cannot read.
---

# Gremlin types in a browser

A Gremlin graph stores Java values: an `int` is not a `long`, a `double` is not a
`bigdecimal`, and a date is not a string. A browser has far fewer types. JavaScript has
one kind of number, and JSON has no dates. This page explains how the viewer carries
Java values through the browser without losing precision, and why it shows you a type
next to every value.

## Every value travels with its type

Between the viewer and the page, every value is a pair: its type, and its value written
as text. An id of `9007199254740993` that is a `long` travels as:

```json
{"t": "long", "v": "9007199254740993"}
```

There are two reasons for this.

**JavaScript numbers lose large whole numbers.** A JavaScript number is a 64-bit
floating-point number. It holds every whole number up to 2⁵³ exactly, and no further.
A Java `long` goes up to 2⁶³. Read as a JavaScript number, `9007199254740993` becomes
`9007199254740992`. For a count, that is a small error. For an id, it is another
vertex. Sent as text, the number arrives as it was.

**The same number can be two different ids.** On some graphs, a vertex with the id
`Long 1` and one with the id `Integer 1` are two different vertices. A plain `1` cannot
say which one it means. So the viewer never uses a bare value to name an element. Inside
the page, a vertex is known as `v:long:1` or `v:int:1`, type included.

The types the viewer knows are listed in [Property types](../reference/types.md).

## A type next to every value

The right pane shows a type next to every value, in a menu you can change. This can look
like more detail than you need. It is there because, in a graph, the type is part of the
value.

Gremlin does not compare a number with a text. Ask for orders with
`has('total', gt(20))`, and an order whose `total` is the text `"35.00"` is passed over
without a word. A sum of totals fails on the first text one. Two vertices whose `age` is
`5` look the same in most tools, but one may hold an `int` and the other a `string`.

So the viewer treats a change of type as an edit, even when the text stays the same.
Choose `double` for a `total` of `19.50`, and **Save** appears. The history then shows
the change as `total: 19.50 (string) → 19.5 (double)`. A save also writes the type you
see, not a type the viewer guessed from the text.

## Mixed types point at a bug

When one property has values of more than one type, something wrote them differently.
That something is usually a bug in an application.

In [Find and fix what your app wrote](../tutorials/debug-your-app.md), a tea shop's
`order` vertices have a `total`. The Schema view lists it as `double (37), string (3)
⚠ mixed types`. A bug like this often comes from two paths through the code: one stores
the number, and another stores the text that a form sent. It goes unnoticed, because the
console prints both the same way:
`total:[41.75]` and `total:[18.50]`. Only the trailing zero gives one away, and only to
a careful eye.

The viewer points such properties out in three places:

- In the **Schema** view, a ⚠ next to the label, and the count of each type next to the
  property.
- In the left pane, under **Mixed types**, a line such as **⚠ order.total double on 37,
  string on 3**. Click it, and the viewer selects the elements with the less common type,
  which are usually the ones to fix.
- In the right pane, the type menu of each value.

## One name, several values: cardinality

A vertex property can hold several values under one name: a person with two `email`
values, for example. TinkerPop calls this *list* or *set cardinality*, as opposed to
*single*. An edge holds one value per name.

The viewer shows each value as a row of its own, with the same name. There is no control
for cardinality. It follows from the rows:

- **One row** with a name is written with `single` cardinality. It replaces what was
  there.
- **Two or more rows** with the same name are written with `list` cardinality. Values
  that did not change keep their ids.
- **`set` cardinality is never used.** If a graph needs it, write those properties with
  the console.

Do not confuse this with the types `list` and `set` in the type menu. Those make *one*
value that is a Java `List` or `Set`, such as `tags: ["tea", "gift"]`, edited as JSON.
Two `tags` rows are two properties. One `tags` row of type `list` is one property whose
value happens to be a list. The Schema view tells them apart: a property with several
values per vertex is marked `(several values)`.

Some graphs have no list cardinality, Amazon Neptune among them. The viewer still offers
several rows there. See [Connect to Amazon Neptune](../how-to/neptune.md).

## Properties on properties

A vertex property can carry properties of its own, called *meta-properties*: an `email`
with a `verified` date, for example. The right pane shows them under the value, as
`verified: 2026-01-31T09:30:00.000Z`. You cannot edit them in the viewer, but a save
keeps them. A value you did not change is left alone, with its id and its
meta-properties. A value you changed is written with the meta-properties it had.

## Exact values: dates, decimals and small numbers

Some types carry more than their text seems to say. The viewer keeps all of it.

- **Dates** are Java `Date` values: a moment in time, to the millisecond. The viewer
  shows and takes them in UTC, as `2026-01-31T09:30:00.000Z`. It does not convert them
  to your time zone, so the value you see is the value that is stored.
- **`bigdecimal`** keeps its scale. `29.46` and `29.460` are different values to Java,
  and so are `1000` and `1E+3`. The viewer writes back exactly what was there.
- **`byte`** is signed, as in Java: from -128 to 127.
- **`float`** and **`double`**, and **`int`**, **`short`**, **`long`** and **`bigint`**,
  stay what they are. A `5` you enter in an `int` row is written as an `int`.

## Values the viewer cannot read

A program that runs inside the Java VM can store almost any object as a property:
an `Instant`, a `LocalDate`, a `Character`, an enum, an array, or a class of its own.
Some of those never reach a program outside the VM. The Gremlin driver has no form for
an `Instant` or a `Character`. Gremlin Server cannot send an enum or an array at all.

Worse, one such value makes the whole query fail. A graph with one enum somewhere in it
could not be read at all. The viewer works around that in four steps:

1. A read of the graph fails with an error about serialization.
2. The viewer tries each property name on its own, on vertices, on edges and on
   meta-properties, to find the names that hold such values.
3. From then on, it reads the values under those names in a careful way. Strings,
   numbers, booleans, dates and UUIDs come as they are. Anything else comes as text:
   the unreadable values, and also lists, maps and `NaN` under the same name, since the
   viewer cannot check what is inside them.
4. After five minutes, it reads those names as usual again. If the values are still
   there, it finds them again. If someone cleaned them up, everything reads normally.

A value read as text shows its text, with the type `other`, and the note **A type that
the viewer cannot read, shown as text. Saving leaves it as it is.** A Java `Duration`
is shown the same way, as text such as `PT1H30M`.

The rest of the viewer is careful around such values:

- **Saving leaves them alone.** You cannot edit them, and a save writes only the
  properties you edited. See [How saving works](saving.md).
- **Duplicate and Create it again… do not copy them.** A message names the properties
  that were left out.
- **Export asks first.** It cannot write those values, so it says which properties
  hold them. **Export without them** writes the rest, if that is what you want. A backup that
  leaves data out should be a choice you make, not a surprise.
- **Replacing the graph on import is refused.** The viewer keeps a copy of the old graph
  to put back if the import fails. It could not write those values back, so it does not
  start. Delete the graph yourself first, if you are sure.

## Related

- [Find and fix what your app wrote](../tutorials/debug-your-app.md): find and fix
  mixed types in a tutorial.
- [Edit properties and their types](../how-to/properties.md): change values, types
  and several values under one name.
- [See the shape of your data](../how-to/schema.md): the Schema view and its
  warnings.
- [Back up and restore a graph](../how-to/backup.md): export, and values that cannot be
  exported.
- [Property types](../reference/types.md): every type, how it is shown, and how to enter it.
- [Compatibility](../reference/compatibility.md): graphs and versions.
