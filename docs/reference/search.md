# Search syntax

What you can type in the search box at the top of the viewer, how it matches, and where it
looks. The filter of the Table view uses the same syntax.

## Summary

| You type | Matches an element when |
|---|---|
| `text` | its label, its id, or the name or value of one of its properties contains the text |
| `key:value` | a value of the property `key` contains `value` |
| `key:=value` | a value of the property `key` is `value` |
| `key:>value` | a value of the property `key` is a number or date greater than `value` |
| `key:<value` | a value of the property `key` is a number or date less than `value` |
| `key:` | the property `key` has a value |
| `label:value`, `id:value` | as `key:value`, on the label or the id. All five forms work. |

All matches of text ignore upper and lower case. An element must match the plain text and
every term.

## Plain text

The words of a search that are not terms are plain text. Together they make one phrase:
`ada moss` finds the elements that contain "ada moss", not those that contain "ada" and
"moss" apart.

The phrase matches an element when one of these contains it:

- the label
- the id, written as text
- the name of a property
- the value of a property, written as the Table view shows it

## Terms

A term is a property key, an operator and a value, with no spaces: `age:>30`.

| Operator | Name | Matches when a value of the property | Example |
|---|---|---|---|
| `:` | contains | contains the text | `status:packed` |
| `:=` | is | is the text, apart from upper and lower case | `country:=Germany` |
| `:>` | more than | is a number or date greater than the bound | `unitPrice:>50` |
| `:<` | less than | is a number or date less than the bound | `orderDate:<1997-01-01` |
| `:` with no value | has | exists | `email:` |

A vertex can hold several values under one key. A term matches when one of them matches.

### Labels and ids

`label` and `id` are always keys, also when no property has that name:

- `label:person` matches labels that contain "person". `label:=person` matches the label
  `person` alone.
- `id:42` matches ids that contain "42", such as `142`. `id:=42` matches the id `42`
  alone.

### Comparisons

`:>` and `:<` compare numbers and dates. They never match a text value, also when the
text holds digits.

| Value type | Bound | Compared as |
|---|---|---|
| `byte`, `short`, `int`, `long`, `bigint` | a whole number, such as `30` | exact whole numbers, also above 2^53 |
| `float`, `double`, `bigdecimal` | a number, such as `-1.5` | numbers |
| `date` | `YYYY-MM-DD`, such as `2026-01-31`, or a time with a zone, such as `2026-01-31T09:30:00Z` | times. `YYYY-MM-DD` is midnight UTC. |

A bound that is not a number or a date matches nothing, and neither do `label:>…` and
`id:>…`. A time without a zone is in the time zone of your browser.

To find values in a range, give two terms: `age:>30 age:<40`.

!!! tip
    `:` finds a date by its start, so `shipped:1996-07` finds all of July 1996. Other
    parts of a date, such as `07-04`, are only found in the loaded part of the graph.

### Quotes

To put a space in the value of a term, put the value in double quotes:
`name:="Ada Moss"`. The quotes are not part of the value. A closing quote is optional at
the end of the box.

Quotes only work in the value of a term. In plain text, a quote is a character to search
for.

### Unknown keys are plain text

A word is a term only if its key is the name of a property that a loaded vertex or edge
has, or `label` or `id`. Upper and lower case do not matter: `AGE:>30` uses the
property `age`.

Any other word with a `:` stays plain text. So you can search for `10:30` or
`http://example.com:8080` as they are.

When only part of the graph is loaded, the server also looks for such a word as a term, for
a property that no loaded element has. If it finds elements that way, the word is a term.
From then on, the page knows that key.

## Where it searches

The viewer searches the loaded elements in the browser at each key press, and when the
search box gets the focus.

If the graph is larger than the limit, or has more edges than the viewer loads, it also
asks the server. The server searches the whole graph:

1. The viewer waits 250 milliseconds after the last key press.
2. The list shows **Searching the whole graph…** with a spinner.
3. The server returns at most 50 vertices and 50 edges, and the vertices at the ends of
   those edges.
4. The list adds what it did not have yet.

While you draw an edge, the list leaves out edges, since an edge cannot be the end of
one.

## The list of hits

The list shows at most 8 vertices and 8 edges. When one kind has fewer than 8 hits, the
other kind can use the free rows, up to 16 hits together.

Each hit shows:

- a swatch in the colour and shape of the label for a vertex, or a line for an edge
- the name: the caption of a vertex, or `from –label→ to` for an edge
- the label, for a vertex
- on the right, the property that matched, as `key: value`. It is left out when it is the
  caption.

When the search has plain text, the hits of each kind are in this order:

1. The id is the text, or the caption starts with it.
2. The caption contains the text.
3. The value of the matching property, or the id, contains the text.
4. The others, such as a match in the label or in a property name.

The last row of the list can be:

| Row | Means |
|---|---|
| **Nothing matches.** | No loaded element matches, and the server found none. |
| **N more. Type more to narrow it down.** | N matches do not fit in the list. |
| **There are more. Type more to narrow it down.** | On a graph larger than the limit: more matches exist, and their number is not known. |

## When you choose a hit

Press ++enter++ on a hit, or click it. The viewer then:

1. Loads the element if it is not loaded yet.
2. Shows its label again, if the label was hidden in the left pane.
3. Opens the Graph view if the Schema view was open. The Table view stays, and lists the
   row.
4. Selects the element and moves the canvas to it. A narrowed canvas adds it.

While you pick the other end of a new edge, a vertex that you choose becomes that end.

## Actions for all matches

The foot of the list has these buttons when there are hits, except while you draw an
edge:

| Button | Key | Does |
|---|---|---|
| **Show all in the graph** | ++shift+enter++ | Opens the Graph view with only the matches, and the ends of matching edges. If there are 500 matches or fewer, it selects them. **Back** returns to what was shown before. |
| **List all in the table** | ++shift+enter++ | In the Table view, puts the search in the filter. If the listed label has no match, the table lists the first label that has one. |
| **Save this search** | | Adds the search to **Saved searches** in the left pane. The button is not there when the search is saved already. |

On a graph larger than the limit, both **Show all** and **List all** first ask the server
for matches, and load them.

## Saved searches

Saved searches are in the left pane, under **Saved searches**, the newest first. Each one
shows how many loaded elements match it. On a graph larger than the limit, the count has
a `+`, because more can match outside the loaded part.

- Click a saved search to do the same as **Show all in the graph**. If nothing matches,
  a message says so.
- Click **×** next to a saved search to forget it.

The browser keeps saved searches in its local storage, for each address of a viewer.
Other browsers and other users do not see them.

## The table filter

The **Filter rows** box of the Table view takes the same syntax. It differs from the
search box in two ways:

- It looks only at the loaded elements. It never asks the server.
- It filters the rows of the listed label. In the list of labels, each count becomes
  `x of y`, and a label with no match is disabled.

## Examples

| Search | Finds |
|---|---|
| `alfreds` | Elements with "alfreds" in the label, the id, a property name or a value. |
| `ada moss` | Elements that contain the phrase "ada moss". |
| `label:customer` | Elements whose label contains "customer". |
| `label:=order shipCountry:=France` | Elements with the label `order` and the value `France` under `shipCountry`. |
| `unitPrice:>50` | Elements with a number above 50 under `unitPrice`. |
| `age:>30 age:<40` | Elements with a number between 30 and 40 under `age`, 30 and 40 left out. |
| `orderDate:<1997-01-01` | Elements with a date before 1 January 1997, midnight UTC, under `orderDate`. |
| `joined:>2026-01-31T09:30:00Z` | Elements with a date after that time under `joined`. |
| `name:="Ada Moss"` | Elements whose `name` is "Ada Moss", in any case. |
| `email:` | Elements that have an `email` property. |
| `discontinued:=true` | Elements with `true` under `discontinued`. |
| `id:=1037` | The elements with the id 1037. A vertex and an edge can share an id. |
| `customer 10:30` | Plain text "customer 10:30", if no element has a property called `10`. |

## Related

- [Find vertices and edges](../how-to/find.md)
- [List, sort and export rows](../how-to/table.md)
- [Keyboard and mouse](keyboard.md)
- [Limits and timings](limits.md)
- [Property types](types.md)
