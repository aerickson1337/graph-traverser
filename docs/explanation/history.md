---
description: The History panel records what one page saw change, not what the database did. What follows from that, and why it is built this way.
---

# What the history is

The **History** panel at the bottom of the screen lists changes to the graph, with the
old and the new value. It looks like a log of the database. It is not one. This page
explains what it is instead, what it can and cannot tell you, and why it works this
way.

## What this page saw, since it was opened

The history is made from the readings described in
[How the viewer stays live](live.md). Each time the page gets a new reading of the
graph, it compares it with the one before. Each difference becomes an entry, with the
time it was *seen*.

So the history is a record kept by one browser tab. It starts when you open the page.
It knows nothing of what happened before. A colleague with the viewer open in another
browser has a history of their own, and the two can differ.

An entry reads like this:

| Entry | Means |
|---|---|
| `+` `order 1041` `added` | A vertex that was not there before |
| `~` `order 1031` `status: paid → shipped` | A property changed value |
| `~` `order 1031` `total: 19.50 (string) → 19.5 (double)` | The same value, as another type |
| `~` `Ada Moss` `phone added: 555-0101` | A property that was not there before |
| `−` `order 1038` `removed, with 3 edges` | A vertex, and the edges that went with it |
| `~` `order 1025` `written again, with the same values` | A property was written again, with the value it had |

The last line is worth a second look. On a vertex, each property has an id of its own,
and a property that is written again gets a new id. So the history notices when your
application writes a value that did not change. That is often a sign of a writer that
saves more than it needs to.

## What follows from that

Because the history is built from readings, a few things follow.

**Two changes between readings show as one.** Readings are about three seconds apart.
If `age` goes from 5 to 6 and then to 7 within that time, the history shows `age: 5 → 7`.
A value that is changed and then changed back shows no new value. On a vertex, it shows
as `written again, with the same values` at most. A vertex that is created and deleted
between two readings never appears.

**Some times nobody was watching.** The page does not read the graph while **Live** is
off, while the tab is hidden, or while there is no connection. When more than 10 seconds
pass between two readings, for one of these reasons or because the computer was asleep,
the strip at the top of the panel draws that time with stripes. They are marked **not
watching** or **no connection**. What changed in that time is found by the first reading
after it. So it is listed at the end of the stripes, with its time as `by 10:41:12`:
some time before then, and after the stripes began.

**On a graph above the limit, it covers the loaded part.** The page reads only the
vertices it has loaded, and the edges between them. A vertex that your application adds
elsewhere is not in the history. On a graph with more edges than the viewer loads, edge
changes are not listed at all. See [How the viewer stays live](live.md).

**It is gone when you reload.** The history lives in the page. To keep it, **Save as
file** downloads it as JSON: every change with the whole element before and after, the
time it was seen, and the times that nobody was watching. **Clear** empties it.

**It keeps the last 5000 changes.** Older ones are dropped. The list shows the newest 300
entries, then says how many more there are.

<figure class="gt-diagram" markdown>
<svg class="gt-diagram--wide" viewBox="0 36 760 150" role="img" aria-labelledby="history-wide-title history-wide-desc">
<title id="history-wide-title">The strip at the top of the History panel</title>
<desc id="history-wide-desc">A time line from 10:30 to now. Bars for added and changed elements stand on the line, and bars for removed ones hang below it. In the middle, a striped stretch marks a time when nobody was watching. Right after it, one tall bar holds the changes found when watching began again, listed as by 10:41:12.</desc>
<defs>
<pattern id="history-wide-stripes" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line class="gt-d-stripe-line" x1="0" y1="0" x2="0" y2="8"/></pattern>
</defs>
<rect class="gt-d-stripe" style="fill:url(#history-wide-stripes)" x="330" y="66" width="200" height="58"/>
<text class="gt-d-label gt-d-label--mid" x="430" y="56">not watching</text>
<line class="gt-d-axis" x1="20" y1="110" x2="740" y2="110"/>
<rect class="gt-d-added" x="40" y="96" width="10" height="14"/>
<rect class="gt-d-changed" x="70" y="100" width="10" height="10"/>
<rect class="gt-d-added" x="110" y="102" width="10" height="8"/>
<rect class="gt-d-changed" x="110" y="90" width="10" height="12"/>
<rect class="gt-d-removed" x="150" y="111" width="10" height="8"/>
<rect class="gt-d-changed" x="200" y="92" width="10" height="18"/>
<rect class="gt-d-added" x="240" y="100" width="10" height="10"/>
<rect class="gt-d-removed" x="240" y="111" width="10" height="5"/>
<rect class="gt-d-changed" x="290" y="102" width="10" height="8"/>
<rect class="gt-d-added" x="536" y="94" width="10" height="16"/>
<rect class="gt-d-changed" x="536" y="82" width="10" height="12"/>
<rect class="gt-d-removed" x="536" y="111" width="10" height="9"/>
<text class="gt-d-label" x="554" y="62">seen at its end:</text>
<text class="gt-d-label gt-d-mono" x="554" y="78">by 10:41:12</text>
<rect class="gt-d-changed" x="600" y="100" width="10" height="10"/>
<rect class="gt-d-added" x="650" y="98" width="10" height="12"/>
<rect class="gt-d-changed" x="700" y="104" width="10" height="6"/>
<text class="gt-d-label" x="20" y="146">10:30</text>
<text class="gt-d-label" x="740" y="146" style="text-anchor:end">now</text>
<rect class="gt-d-added" x="20" y="166" width="10" height="10"/>
<text class="gt-d-label" x="36" y="175">added</text>
<rect class="gt-d-changed" x="100" y="166" width="10" height="10"/>
<text class="gt-d-label" x="116" y="175">changed</text>
<rect class="gt-d-removed" x="195" y="166" width="10" height="10"/>
<text class="gt-d-label" x="211" y="175">removed</text>
<rect class="gt-d-stripe" style="fill:url(#history-wide-stripes)" x="290" y="165" width="24" height="12"/>
<text class="gt-d-label" x="322" y="175">not watching, or no connection</text>
</svg>
<svg class="gt-diagram--tall" viewBox="0 36 380 180" role="img" aria-labelledby="history-tall-title history-tall-desc">
<title id="history-tall-title">The strip at the top of the History panel</title>
<desc id="history-tall-desc">A time line from 10:30 to now. Bars for added and changed elements stand on the line, and bars for removed ones hang below it. In the middle, a striped stretch marks a time when nobody was watching. Right after it, one tall bar holds the changes found when watching began again, listed as by 10:41:12.</desc>
<defs>
<pattern id="history-tall-stripes" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line class="gt-d-stripe-line" x1="0" y1="0" x2="0" y2="8"/></pattern>
</defs>
<rect class="gt-d-stripe" style="fill:url(#history-tall-stripes)" x="150" y="66" width="104" height="58"/>
<text class="gt-d-label gt-d-label--mid" x="202" y="56">not watching</text>
<line class="gt-d-axis" x1="20" y1="110" x2="360" y2="110"/>
<rect class="gt-d-added" x="28" y="96" width="10" height="14"/>
<rect class="gt-d-changed" x="50" y="100" width="10" height="10"/>
<rect class="gt-d-added" x="72" y="102" width="10" height="8"/>
<rect class="gt-d-changed" x="72" y="90" width="10" height="12"/>
<rect class="gt-d-removed" x="94" y="111" width="10" height="8"/>
<rect class="gt-d-changed" x="116" y="92" width="10" height="18"/>
<rect class="gt-d-added" x="260" y="94" width="10" height="16"/>
<rect class="gt-d-changed" x="260" y="82" width="10" height="12"/>
<rect class="gt-d-removed" x="260" y="111" width="10" height="9"/>
<text class="gt-d-label" x="276" y="62">at its end:</text>
<text class="gt-d-label gt-d-mono" x="276" y="78">by 10:41:12</text>
<rect class="gt-d-changed" x="304" y="100" width="10" height="10"/>
<rect class="gt-d-added" x="336" y="98" width="10" height="12"/>
<text class="gt-d-label" x="20" y="146">10:30</text>
<text class="gt-d-label" x="360" y="146" style="text-anchor:end">now</text>
<rect class="gt-d-added" x="20" y="166" width="10" height="10"/>
<text class="gt-d-label" x="36" y="175">added</text>
<rect class="gt-d-changed" x="100" y="166" width="10" height="10"/>
<text class="gt-d-label" x="116" y="175">changed</text>
<rect class="gt-d-removed" x="195" y="166" width="10" height="10"/>
<text class="gt-d-label" x="211" y="175">removed</text>
<rect class="gt-d-stripe" style="fill:url(#history-tall-stripes)" x="20" y="191" width="24" height="12"/>
<text class="gt-d-label" x="52" y="201">not watching, or no connection</text>
</svg>
<figcaption>The strip above the list. Whatever changed during the stripes is listed at their end, because that is when the page found it.</figcaption>
</figure>

In words: the strip is a time line, from the start of the chosen range to now. Added
and changed elements are bars that stand on the line, and removed ones hang below it.
A striped stretch is a time when nobody was watching. The changes from that time form
one bar right after the stripes, and the list shows them as `by 10:41:12`.

## Why it is built this way

TinkerPop has no feed of changes that a client can follow. Gremlin Server answers the
queries it is sent, and that is all. Some databases have a change feed of their own,
outside Gremlin, but each one works differently, and many have none.

The viewer could have added one: a trigger, a timestamp property on every element, or
a log written next to the graph. Each of those would change your graph, or ask you to
install something next to it. The viewer does none of these. It only reads.

So it compares readings. That works with any TinkerPop graph, with nothing to set up.
The price is what this page describes: changes between readings merge, and nothing is
seen while nobody looks. The history is honest about that price. It marks every time
it could not see, and it dates what it found after such a time as `by`, not as the
moment it happened.

If you need every change, in order, with its author, that has to come from your
application or your database. The history is for watching, and for finding out what a
piece of code did to the graph a moment ago.

## Removed elements stay

When an element is removed, it is gone from the graph. There is nothing left to read.
The history still has it, as it was in the last reading before it went.

Click a removal in the list, and the right pane shows the element: its id, its label and
its properties, under **Removed at 10:41:12. This is how it was last seen.** You can copy
it as JSON. For a vertex, **Create it again…** opens a new-vertex form with its label and
properties.

What comes back is a new vertex that looks like the old one. Its edges do not come
back: the form holds the label and the properties, nothing more. The graph gives it
a new id, unless you enter the old one under **Choose the id yourself**. Properties of
a type that the viewer cannot read are not copied. See
[Delete, and bring a vertex back](../how-to/delete-restore.md).

## The you tag

Entries tagged **you** are changes made in this page: what you saved, created or
deleted, and what an import or test data added. The page made those requests itself, so
it knows the changes are yours.

Changes made by a console query are not tagged. The page cannot tell what a query did,
so it finds those changes in the next reading, like anyone else's. Changes you make in
another tab are not tagged either: to this page, that tab is another writer.

This is why the history makes a good record of a debugging session. Everything tagged
**you** is a change you made through the page. The rest came from your application,
from another writer, or from your own console queries.

## Related

- [Change a graph and watch it happen](../tutorials/edit-and-watch.md): a tutorial that
  uses the history.
- [Find and fix what your app wrote](../tutorials/debug-your-app.md): the history as a
  record of your fixes.
- [Watch your application write](../how-to/watch-app.md): follow your application's
  writes as they happen.
- [Delete, and bring a vertex back](../how-to/delete-restore.md): create a
  removed vertex again.
- [How the viewer stays live](live.md): where the readings come from.
- [The screen](../reference/screen.md): every control of the History panel.
- [File formats](../reference/files.md): the JSON that **Save as file** writes.
- [Limits and timings](../reference/limits.md): the 10 seconds, the 5000 changes and the
  other numbers.
