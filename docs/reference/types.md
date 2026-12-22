# Property types

Every type that a property value can have in the viewer, the Java type it stands for, and
how to type a value of it in the editor. It also gives the rules for cardinality,
meta-properties and ids. Why the viewer keeps exact types is in
[Gremlin types in a browser](../explanation/types.md).

## Types in the editor

The type menu of a property offers these types, in this order:

| Type | Java type | Type the value as | Example |
|---|---|---|---|
| `string` | `java.lang.String` | Any text, also empty. It is kept exactly, with its spaces. | `Ada Moss` |
| `int` | `java.lang.Integer` | A whole number from -2147483648 to 2147483647. | `36` |
| `long` | `java.lang.Long` | A whole number from -9223372036854775808 to 9223372036854775807. | `9007199254740993` |
| `double` | `java.lang.Double` | A number, with an optional exponent. Also `NaN`, `Infinity`, `-Infinity`, `Inf` and `-Inf`. | `29.46`, `6.02e23` |
| `bool` | `java.lang.Boolean` | `true` or `false`, from a list. | `true` |
| `date` | `java.util.Date` | A date and time in UTC. See [Dates](#dates). | `2026-01-31T09:30:00Z` |
| `uuid` | `java.util.UUID` | 32 hexadecimal digits in groups of 8, 4, 4, 4 and 12, in any case. The viewer stores it in lowercase. | `123e4567-e89b-12d3-a456-426614174000` |
| `list` | `java.util.List` | A JSON array. See [Lists, sets and maps](#lists-sets-and-maps). | `["a", 1, true]` |
| `set` | `java.util.Set` | A JSON array, with no value twice. | `["red", "blue"]` |
| `map` | `java.util.Map` | A JSON object. | `{"x": 1, "y": 2}` |
| `float` | `java.lang.Float` | As `double`, in the range of a 32-bit float. | `1.5` |
| `short` | `java.lang.Short` | A whole number from -32768 to 32767. | `512` |
| `byte` | `java.lang.Byte` | A whole number from -128 to 127. | `-3` |
| `bigint` | `java.math.BigInteger` | A whole number of any size. A `+` sign is not allowed. | `123456789012345678901234567890` |
| `bigdecimal` | `java.math.BigDecimal` | A number with an optional exponent. The scale stays as you type it: `29.50` stays `29.50`. | `29.50`, `1E+3` |
| `bytes` | `java.nio.ByteBuffer` | Base64, with padding. | `aGVsbG8=` |

For every type but `string`, the viewer removes spaces at the start and the end of the
text. For `byte`, `short`, `int` and `long`, a `+` sign before the number is allowed.

The right pane shows the type of each value next to its key, and the Table view shows it
in the tooltip of each cell.

## Errors in the editor

The viewer checks each value when you click **Save** or **Create**. A value that does not
fit its type gets a message under its row, in red, and nothing is saved.

| Message | Types | Cause |
|---|---|---|
| `Enter a {type}, or remove the property` | all but `string` | The value is empty. |
| `Name this property` | all | The row has a value but no name. A new row with no name and no value is left out. |
| `Whole numbers only` | `byte`, `short`, `int`, `long`, `bigint` | The value is not a whole number. |
| `Too large for int. Try long` | `byte`, `short`, `int` | The number is out of the range of the type, above or below it. The message names the type. |
| `Too large for long` | `long` | The number is out of the range of a long. |
| `Not a number` | `float`, `double`, `bigdecimal` | The value is not a number. `bigdecimal` does not take `NaN` or `Infinity`. |
| `true or false` | `bool` | The value is not `true` or `false`. |
| `Too large for float. Try double` | `float`, `double` | The number is out of the range of the type. |
| `Bytes are written in Base64, such as aGVsbG8=` | `bytes` | The value is not Base64. |
| `Not a UUID` | `uuid` | The value is not a UUID. |
| `Use a UTC time like 2026-01-31T09:30:00Z` | `date` | The browser cannot read the value as a time. |
| `Not valid JSON. Example: ["a", "b"]` | `list`, `set` | The value is not JSON. |
| `Not valid JSON. Example: {"a": 1}` | `map` | The value is not JSON. |
| `A list looks like ["a", "b"]` | `list` | The JSON is not an array. |
| `A set looks like ["a", "b"]` | `set` | The JSON is not an array. |
| `A map looks like {"a": 1}` | `map` | The JSON is not an object. |
| `A set cannot hold the same value twice` | `set` | Two items have the same type and value. |
| `{n} is too large for JSON. Put it in quotes in a long list` | `list`, `set`, `map` | A whole number in the JSON is above 2^53 in size. |

The browser does not check `bytes`, or the range of a `float`. The server checks them when
you save, and refuses the save with an error message.

## Another type for a value

Choose another type in the menu of a row to change the type of its value. The text of the
value stays, and is read again as the new type.

- A change of the type alone counts as an edit, also when the text stays the same.
- A change to `bool` sets the value to `true`, unless the text was `false`.
- In a new row, a name that the label has already sets the type that the label uses most
  for it, if the value is still empty.

## Dates

The viewer stores dates in UTC, with milliseconds. It shows them in the form
`2026-01-31T09:30:00.000Z`.

| You type | The viewer stores |
|---|---|
| `2026-01-31` | 31 January 2026, 00:00 UTC |
| `2026-01-31 09:30` or `2026-01-31T09:30` | 09:30 UTC |
| `2026-01-31 09:30:15` or `2026-01-31T09:30:15.250` | that time, in UTC |
| `2026-01-31T09:30:00Z` | 09:30 UTC |
| `2026-01-31T11:30:00+02:00` | 09:30 UTC: a time with a zone is changed to UTC |

A date without a zone is always UTC, never the time zone of your computer. Other forms
that the browser can read as a time are accepted too, but the forms above are the ones to
use.

A year before 0 or after 9999 shows with a sign and six digits, such as
`+012026-01-31T00:00:00.000Z`.

## Lists, sets and maps

The editor shows a `list`, `set` or `map` as JSON, and you edit it as JSON. JSON has
fewer types than Gremlin, so the viewer gives each item a type when it saves:

1. An item keeps the type of the item that was at the same place before, if the new value
   fits that type.
2. Else it takes the type of another item of the old value that it fits.
3. Else the viewer gives it a type from the JSON:

    | JSON | Type |
    |---|---|
    | a whole number between -2^31 and 2^31 | `int` |
    | a larger whole number | `long` |
    | another number | `double` |
    | `true` or `false` | `bool` |
    | text | `string` |
    | `null` | `null` |
    | an array | `list` |
    | an object | `map` |

So a list of `long` values stays a list of `long` values when you add an item, and a list
of dates stays a list of dates if you type the new date as text.

More rules:

- A number that JSON cannot hold exactly, beyond 2^53, shows as text in quotes. It keeps
  its type when you save.
- The keys of a JSON object are text. A key of a `map` keeps the type it had, such as
  `int`. A new key is a `string`. The key of a map cannot be a list, a set or a map.
- Lists, sets and maps can hold lists, sets and maps.
- A `set` shows its items in a fixed order, not in the order they were written. So do the
  keys of a `map`.
- A change from `list` to `set`, or back, keeps the types of the items. A change to or
  from `map` does not.

## Values that are edited differently

| Type | Means | In the editor |
|---|---|---|
| `null` | The property holds a null value. | Shown as `null`. Choose another type to give it a value. A value cannot be changed into `null`. |
| `other` | A value of a type that the viewer cannot read, such as a `java.time.Instant`. Its text comes from the Gremlin server. | Shown as text with the note "A type that the viewer can only show, as text. Saving leaves it as it is." The value and the type cannot be changed. |

A `java.time.Duration` also shows as `other`, as text such as `PT1H30M`.

**Duplicate** and **Create it again…** do not copy values of type `other`. A message names
the properties that they leave out. The types are listed in
[Compatibility](compatibility.md).

Inside a `list`, `set` or `map`, an item can be `null`.

## Cardinality

The editor has no control for cardinality. It follows from the rows of the form:

| Element | Rows with one key | Saved as |
|---|---|---|
| Vertex | one | one value, with `single` cardinality |
| Vertex | two or more | one value for each row, with `list` cardinality |
| Edge | one | one value |
| Edge | two or more | refused on **Save** with the message "An edge can hold only one value per property name." In the **New edge** form, the last row wins. |

- To give a vertex a second value under a key, add a row with the same name.
- A key with several values shows as several rows with the same name.
- The viewer never writes `set` cardinality.
- The types `list` and `set` in the type menu are types of one value, which holds a Java
  `List` or `Set`. They are not cardinalities.
- In the Table view and in CSV files, a key with several values shows as a list,
  `[a, b]`.

## Meta-properties

A property of a vertex can have properties of its own, called meta-properties. The editor
shows them under the value of the row, as `key: value`.

- They cannot be edited in the viewer.
- A save of the row keeps them.
- **Duplicate** copies them.
- Edges have no meta-properties.

## Ids of new elements

The **New vertex** and **New edge** forms have the part **Choose the id yourself**. It has
an **Id** box and an **Id type** menu.

| Id type | Java type |
|---|---|
| `string` | `java.lang.String` |
| `long` | `java.lang.Long` |
| `int` | `java.lang.Integer` |
| `uuid` | `java.util.UUID` |

- If **Id** is empty, the graph picks the id.
- The id is checked as a value of its type, with the messages above.
- The graph can refuse an id of a type that it does not take.

The right pane shows the id of each element with its type, as `id (long)`.

## Related

- [Gremlin types in a browser](../explanation/types.md)
- [Edit properties and their types](../how-to/properties.md)
- [Change a vertex's label](../how-to/relabel.md)
- [Compatibility](compatibility.md)
- [File formats](files.md)
- [Search syntax](search.md)
