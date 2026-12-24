---
description: How the viewer notices changes that other programs make to the graph, what that costs the database, and where it stops working.
---

# How the viewer stays live

Gremlin Server answers queries. It does not tell anyone that the graph changed. Still,
when your application writes a vertex, it appears in the viewer a few seconds later,
with a green halo. This page explains how: who reads the graph, how often, and for
whom. It also covers what that costs a database that other people use, and what changes
when the graph is larger than the viewer loads.

## One watcher reads for every browser

Inside each running viewer there is one *watcher*. While someone has the page open, the
watcher reads the graph: the vertices, up to the limit set by `-limit`, and the edges
between them. Three seconds after one read ends, the next one begins. A graph is never
read twice at the same time.

A slow read gets a longer rest. The viewer waits nine times as long as the read took, up to
30 seconds. So watching takes about a tenth of the database's time, and not a third. On a
graph that takes one second to read, a change shows up within about ten seconds. **↻** and
your own changes do not wait for that.

Each reading gets a tag, an ETag, made from a hash of its contents. Two readings of an
unchanged graph get the same tag.

The watcher reads for every browser at once. Open the viewer in ten tabs, or have five
colleagues open it, and the database still sees one read every three seconds. A test in
the code opens twenty requests at the same moment and checks that the graph is read
once.

When nobody has asked for the graph for a minute, the watcher stops. The database then
sees no reads at all. The next page that asks starts the watcher again.

<figure class="gt-diagram" markdown>
<svg class="gt-diagram--wide" viewBox="0 0 760 250" role="img" aria-labelledby="live-wide-title live-wide-desc">
<title id="live-wide-title">One read of the graph serves every browser</title>
<desc id="live-wide-desc">Three browsers each hold a request to the viewer for up to 25 seconds. Inside the viewer, one watcher reads the graph from Gremlin Server every 3 seconds, and the same reading answers all three browsers. Your application writes to Gremlin Server directly.</desc>
<defs>
<marker id="live-wide-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="10" orient="auto"><path class="gt-d-head" d="M0 1 9 5 0 9z"/></marker>
<marker id="live-wide-arrow-accent" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" orient="auto"><path class="gt-d-head gt-d-head--accent" d="M0 1 9 5 0 9z"/></marker>
</defs>
<rect class="gt-d-box" x="20" y="30" width="160" height="50" rx="10"/>
<text class="gt-d-title" x="100" y="52">Browser</text>
<text class="gt-d-sub" x="100" y="70">you</text>
<rect class="gt-d-box" x="20" y="105" width="160" height="50" rx="10"/>
<text class="gt-d-title" x="100" y="127">Browser</text>
<text class="gt-d-sub" x="100" y="145">a colleague</text>
<rect class="gt-d-box" x="20" y="180" width="160" height="50" rx="10"/>
<text class="gt-d-title" x="100" y="202">Browser</text>
<text class="gt-d-sub" x="100" y="220">another tab</text>
<path class="gt-d-line" d="M180 55H298" marker-end="url(#live-wide-arrow)"/>
<path class="gt-d-line" d="M180 130H298" marker-end="url(#live-wide-arrow)"/>
<path class="gt-d-line" d="M180 205H298" marker-end="url(#live-wide-arrow)"/>
<text class="gt-d-label gt-d-label--mid" x="240" y="46">held up to 25 s</text>
<rect class="gt-d-box gt-d-box--ink" x="300" y="30" width="180" height="200" rx="12"/>
<text class="gt-d-title gt-d-title--on-ink" x="390" y="112">The viewer</text>
<text class="gt-d-sub gt-d-sub--on-ink" x="390" y="134">one watcher</text>
<text class="gt-d-sub gt-d-sub--on-ink" x="390" y="152">one read for all</text>
<path class="gt-d-line gt-d-line--accent" d="M480 180H588" marker-end="url(#live-wide-arrow-accent)"/>
<text class="gt-d-label gt-d-label--mid" x="534" y="170">every 3 s</text>
<rect class="gt-d-box" x="590" y="30" width="150" height="50" rx="10"/>
<text class="gt-d-title" x="665" y="52">Your app</text>
<text class="gt-d-sub" x="665" y="70">or your tests</text>
<path class="gt-d-line" d="M665 80V148" marker-end="url(#live-wide-arrow)"/>
<text class="gt-d-label" x="675" y="118">writes</text>
<rect class="gt-d-box" x="590" y="150" width="150" height="60" rx="10"/>
<text class="gt-d-title" x="665" y="176">Gremlin Server</text>
<text class="gt-d-sub" x="665" y="196">the graph</text>
</svg>
<svg class="gt-diagram--tall" viewBox="0 0 380 500" role="img" aria-labelledby="live-tall-title live-tall-desc">
<title id="live-tall-title">One read of the graph serves every browser</title>
<desc id="live-tall-desc">Three browsers each hold a request to the viewer for up to 25 seconds. Inside the viewer, one watcher reads the graph from Gremlin Server every 3 seconds, and the same reading answers all three browsers. Your application writes to Gremlin Server directly.</desc>
<defs>
<marker id="live-tall-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="10" markerHeight="10" orient="auto"><path class="gt-d-head" d="M0 1 9 5 0 9z"/></marker>
<marker id="live-tall-arrow-accent" viewBox="0 0 10 10" refX="9" refY="5" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" orient="auto"><path class="gt-d-head gt-d-head--accent" d="M0 1 9 5 0 9z"/></marker>
</defs>
<rect class="gt-d-box" x="10" y="20" width="110" height="50" rx="10"/>
<text class="gt-d-title" x="65" y="42">Browser</text>
<text class="gt-d-sub" x="65" y="60">you</text>
<rect class="gt-d-box" x="135" y="20" width="110" height="50" rx="10"/>
<text class="gt-d-title" x="190" y="42">Browser</text>
<text class="gt-d-sub" x="190" y="60">a colleague</text>
<rect class="gt-d-box" x="260" y="20" width="110" height="50" rx="10"/>
<text class="gt-d-title" x="315" y="42">Browser</text>
<text class="gt-d-sub" x="315" y="60">another tab</text>
<path class="gt-d-line" d="M65 70V128" marker-end="url(#live-tall-arrow)"/>
<path class="gt-d-line" d="M190 70V128" marker-end="url(#live-tall-arrow)"/>
<path class="gt-d-line" d="M315 70V128" marker-end="url(#live-tall-arrow)"/>
<text class="gt-d-label" x="198" y="104">held up to 25 s</text>
<rect class="gt-d-box gt-d-box--ink" x="40" y="130" width="300" height="90" rx="12"/>
<text class="gt-d-title gt-d-title--on-ink" x="190" y="166">The viewer</text>
<text class="gt-d-sub gt-d-sub--on-ink" x="190" y="188">one watcher, one read for all</text>
<path class="gt-d-line gt-d-line--accent" d="M190 220V308" marker-end="url(#live-tall-arrow-accent)"/>
<text class="gt-d-label" x="202" y="268">every 3 s</text>
<rect class="gt-d-box" x="100" y="310" width="180" height="60" rx="10"/>
<text class="gt-d-title" x="190" y="336">Gremlin Server</text>
<text class="gt-d-sub" x="190" y="356">the graph</text>
<path class="gt-d-line" d="M190 430V372" marker-end="url(#live-tall-arrow)"/>
<text class="gt-d-label" x="202" y="406">writes</text>
<rect class="gt-d-box" x="100" y="430" width="180" height="50" rx="10"/>
<text class="gt-d-title" x="190" y="452">Your app</text>
<text class="gt-d-sub" x="190" y="470">or your tests</text>
</svg>
<figcaption>Many browsers, one read. The database sees the same load whether one person watches or twenty.</figcaption>
</figure>

In words, the diagram shows this:

1. Each open page sends the viewer a request for the graph, with the tag of the version
   it already has. The viewer holds that request for up to 25 seconds.
2. Inside the viewer, one watcher reads the graph from Gremlin Server, 3 seconds after
   its previous read ended.
3. When a reading differs from the version a page has, the viewer answers that page's
   request with it. Every page gets the same reading.
4. When 25 seconds pass without a change, the viewer answers *304 Not Modified*, with no
   body. The page asks again.
5. Your application writes to Gremlin Server directly, past the viewer. The watcher's
   next read finds what it wrote.

## A request that waits for a change

The page does not ask "has anything changed?" every few seconds. It asks once, and the
viewer answers when there is something to say. This is a *long poll*.

In HTTP terms, the page sends `GET api/graph?wait=25` with an `If-None-Match` header that
holds the tag of its current version. The viewer compares each new reading's tag with
that one. On the first reading that differs, it sends the whole reading. If nothing
differs within 25 seconds, it sends `304`, and the page sends the same request again.
The page waits at least one second between the start of one request and the next, so
a graph that changes all the time cannot keep it busy.

On a quiet graph, each page therefore sends about one request every 25 seconds. A change
that your application writes shows up within about three seconds, plus the time a read
takes.

## Your own writes show at once

Changes that you make in the viewer do not wait for the next read, for two reasons.

First, the page that made a change takes the answer to its own write and shows it at
once. It does not wait to find the change in a reading. These changes are tagged
**you** in the [history](history.md).

Second, the viewer counts its writes: saves, new elements, deletes, imports, test data
and console queries. The console counts as a write because there is no telling what a
query does. After each write, the watcher starts a new read without waiting three
seconds. If a read is under way, the new one starts as soon as it ends. No page gets a
reading that began before the write. So a colleague sees your save as soon as that read
is done.

## Changes are found by comparing

The viewer does not send a list of changes. It sends the whole graph that it read, and
the page compares it with the version before. Every vertex and edge is matched by its id,
type included. An element that appears is *added*, one that differs is *changed*, and
one that is no longer there is *removed*.

A few details make the comparison say what you would expect:

- **A label or ends that differ count as a change.** An id can be used again after a
  delete, so a vertex with the same id and another label is reported as changed:
  `label: a → b`.
- **Edges that go with their vertex are not news.** When a vertex is removed, its edges
  are counted on it: `removed, with 3 edges`.
- **The first load is not news.** The graph you see when you open the page is not marked
  as added.

On the canvas, added and changed elements get a green or blue halo for a few seconds.
Removed elements disappear from the canvas, and live on in the history.

## Each view has a watcher of its own

A [view](../reference/views.md) is a named part of the graph, such as the orders of the last
week. While someone has it open, it has a watcher that works in the same way: one read
for everyone with that view.

People can look back a different time in the same view: one a day, another a month. The
viewer does not read twice for that. It reads as far back as the longest time that someone
looks at, and cuts the shorter ones from that reading in memory. The result is the same as
a read of only the shorter time. When the person with the longest time leaves, the reads
get shorter again.

That is why a view suits a large graph that many people use. Ten people on one view cost
the database about the same as one. Without a view, a graph above the limit does not share
its reads, as the next section explains.

## Above the limit, each page reads for itself

Everything above works on the whole graph, up to the limit of vertices set by
`-limit`. A larger graph is loaded only in part: the viewer takes as many vertices as the
limit allows, in the order the graph returns them. You reach the rest with search and
**Expand**. See
[Work with a graph larger than the limit](../how-to/large-graphs.md).

On such a graph, each page has loaded a different part. One shared reading cannot serve
them all. So each page re-reads its own part instead: every 3 seconds, it sends the ids
of the vertices it has loaded, and gets back those vertices and the edges between them.
If nothing changed since its last read, the answer says only that, but the database still
does the whole read.

These reads are not shared. Five pages mean five reads every three seconds. Each read can
be larger than the limit, since the loaded part grows with every **Expand** and search
hit. **Back** and **Reset** make it smaller again.

This has two consequences for what you see:

- **New vertices outside the loaded part do not appear.** The page asks only for the ids
  it has. A vertex that your application adds elsewhere shows up when you search for it
  or expand into it.
- **Removals are reported only for what was loaded.** A vertex that is gone from the
  loaded part is noted as removed.

Edges have a cap of their own: any read loads at most 20,000 edges. Above that, the
canvas says **The graph has too many edges to load them all.** Which edges make the
cut can differ from one read to the next. So on such a graph, the viewer reports changes
to vertices, but not to edges.

## What it costs a shared database

A read of the whole graph asks for every vertex up to the limit, and every edge up to
the cap. On a small development graph, that is nothing. On a busy cluster that other
people use, a read of 2,000 vertices and their edges every three seconds is a load you
should choose on purpose.

Some ways to make it smaller:

- **Offer views.** A view reads the part that people need, and shares it. See
  [Open only the part you need](../how-to/views.md).
- **Lower the limit.** `-limit 200`, or `Limit` in the Go package, makes each shared
  read smaller. Above the limit, remember that each page then reads its own part.
- **Turn Live off.** With **Live** off, the page does not ask for changes. **↻**
  (++r++) reads once, when you want it to.
- **Close the tab.** The watcher stops one minute after the last request.

The numbers in this page are listed with the others in
[Limits and timings](../reference/limits.md).

## Pausing: Live off and hidden tabs

A page asks for changes only while two things are true: **Live** is on, and the tab is
visible. Turn **Live** off, or switch to another tab, and the page stops asking. If no
other page is watching, the viewer stops reading a minute later. An answer that arrives
after **Live** was turned off is dropped.

When the page starts asking again, its next reading is compared with the last one it
had. What changed in between is found then. If the pause lasted more than ten seconds,
the history marks it as a time when nobody was watching, and lists those changes at its
end. See
[What the history is](history.md).

## When the connection breaks

Two connections can break: the one from the viewer to Gremlin Server, and the one from
your browser to the viewer.

If the viewer cannot reach Gremlin Server, a red banner says **Cannot read the graph
at …**. Once a graph has been loaded, it adds that what you see may be out of date. The
page keeps trying every three seconds, also with **Live** off. The viewer opens a new
connection on the next request, so nothing needs to be restarted when the database
comes back. The viewer can also start before the database, and waits for it.

If the browser cannot reach the viewer, the banner says **graph-traverser itself is not
answering. Is it still running?**

When the connection is back, the page reads the graph again. If it was gone for more
than ten seconds, the history shows that time as striped, and lists what changed in it
at its end.

## Related

- [Change a graph and watch it happen](../tutorials/edit-and-watch.md): see the halos
  and the history in a tutorial.
- [Watch your application write](../how-to/watch-app.md): run your application with
  the viewer open.
- [Work with a graph larger than the limit](../how-to/large-graphs.md): search and
  expand on a graph that is loaded in part.
- [What the history is](history.md): what the page records from these readings.
- [Limits and timings](../reference/limits.md): every interval and cap in one place.
- [Command line and environment](../reference/options.md): `-limit` and the other flags.
- [HTTP API](../reference/http-api.md): `GET api/graph` and its `wait` parameter.
