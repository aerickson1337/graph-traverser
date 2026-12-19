---
description: Find vertices and edges by text, by one property, by comparison or by exact value; show every match on the graph; save a search.
---

# Find vertices and edges

Use this guide when you know something about an element, such as a name, a value or a
label, and want to see it on the canvas. Every search in this guide uses the box in the
middle of the top bar. [Search syntax](../reference/search.md) lists every rule.

## Find an element by any text

1. Press ++slash++ to go to the search box.
2. Type some text, such as `alfreds` or `10643`.
3. Press ++down++ or ++up++ to move to a hit.
4. Press ++enter++ to choose it.

The search looks in labels, in ids, and in the names and values of all properties. It
ignores upper and lower case. The viewer selects the hit and centres the canvas on it.

## Look in one property

Type the property's name, a colon, and the text: `city:berlin`. The value must contain
the text.

Two names work on every element: `label:` and `id:`. For example, `label:supplier`
finds every supplier.

## Compare numbers and dates

Use `>` or `<` after the colon:

| Search | Finds |
|---|---|
| `unitPrice:>50` | elements whose `unitPrice` is more than 50 |
| `age:<30` | elements whose `age` is less than 30 |
| `orderDate:>1998-04-01` | elements with an `orderDate` after 1 April 1998 |

<figure class="gt-shot gt-shot--half" markdown="span">
  ![The search box with unitPrice:>50, and a list of products and order lines. Each hit shows on the right the unitPrice that matched.](../assets/shots/find-compare-light.webp#only-light){ loading=lazy }
  ![The search box with unitPrice:>50, and a list of products and order lines. Each hit shows on the right the unitPrice that matched.](../assets/shots/find-compare-dark.webp#only-dark){ loading=lazy }
  <figcaption>A comparison finds vertices and edges. The right column shows the value that matched.</figcaption>
</figure>

## Find an exact value

Use `:=`. The value must be the same, apart from upper and lower case:
`country:=Germany`. Put a value with spaces in quotes: `name:="Ada Moss"`.

## Find elements that have a property

Type the name and a colon, with nothing after it: `fax:`. This finds the elements that
have a `fax`, whatever its value.

## Combine several terms

Separate the terms with spaces. An element must match all of them:
`label:order shipCountry:=France freight:>100`.

!!! note "A name that no element has is plain text"
    The viewer takes `key:value` as a term only when some loaded element has a property
    called `key`, in upper or lower case. Otherwise it searches for the text as it is, so `10:30` finds the
    text "10:30".

## Show every match on the graph

The list shows at most 16 hits: 8 vertices and 8 edges, or more of one kind when the
other has fewer. To see all matches at once:

1. Type the search.
2. Press ++shift+enter++, or click **Show all in the graph** at the bottom of the list.

The canvas shows only the matches, and the two ends of each matching edge. If there are
500 matches or fewer, the viewer also selects them all. Press ++b++ to go back to what
the canvas showed before.

<figure class="gt-shot" markdown="span">
  ![The canvas shows only the 14 customers whose country is Germany. They are selected, and the right pane lists them.](../assets/shots/find-show-all-light.webp#only-light){ width="1280" height="800" loading=lazy }
  ![The canvas shows only the 14 customers whose country is Germany. They are selected, and the right pane lists them.](../assets/shots/find-show-all-dark.webp#only-dark){ width="1280" height="800" loading=lazy }
  <figcaption><code>country:=Germany</code>, then <kbd>Shift</kbd>+<kbd>Enter</kbd>: the German customers, selected.</figcaption>
</figure>

In the **Table** view, the same key says **List all in the table**. It fills the table's
filter with your search instead.

## Save a search

Keep a search that you use often, such as one that finds a known problem:

1. Type the search.
2. Click **Save this search** at the bottom of the list.

The search appears in the left pane, under **Saved searches**, with its number of
matches. Click it to show its matches on the graph. Click **×** to forget it.

<figure class="gt-shot gt-shot--narrow" markdown="span">
  ![The left pane with two saved searches under the labels: unitsInStock:<5 and discontinued:=true, each with 8 matches and a cross to forget it.](../assets/shots/find-saved-light.webp#only-light){ loading=lazy }
  ![The left pane with two saved searches under the labels: unitsInStock:<5 and discontinued:=true, each with 8 matches and a cross to forget it.](../assets/shots/find-saved-dark.webp#only-dark){ loading=lazy }
  <figcaption>Saved searches keep their count up to date as the graph changes.</figcaption>
</figure>

The browser keeps saved searches, for this viewer's address only. Another browser does
not see them.

## If something goes wrong

| Problem | Cause | Fix |
|---|---|---|
| `total:>20` misses some elements | `>` and `<` compare only numbers and dates. A value stored as text, such as `"49.90"`, never matches. | Look for mixed types in the **Schema** view. See [See the shape of your data](schema.md). |
| A term finds text, not a property | No loaded element has a property with that name. | Check the name in the **Schema** view. |
| The list ends with **… more. Type more to narrow it down.** | More elements match than the list holds. | Add a term, or press ++shift+enter++ to see them all. |
| The hit is not on the canvas | Its label is hidden in the left pane. | Choose the hit anyway: the viewer shows its label again. |

## Related

- [Search syntax](../reference/search.md): every rule, and how a search works on a graph
  larger than the limit.
- [Follow a vertex's connections](neighborhood.md): what to do once you found it.
- [List, sort and export rows](table.md): the same search as a filter on a table.
