---
description: What you miss when you read a graph only through query results, what a picture shows at once, where a picture is the wrong tool, and the debugging loop the viewer is built around.
---

# Why look at a graph

Most people meet their graph database through a console. They type a query, and get a
list back. This page asks what gets lost on the way, what a picture gives back, and
where a picture is no help at all. It ends with the loop that the viewer is built
around, for the developers of applications that write to a graph.

## Reading a graph through query results

A customer of a small tea shop writes to support: one of her orders never arrived. You
open a Gremlin console and ask for her orders:

```groovy
g.V().has('customer', 'name', 'Ada Moss').out('placed').valueMap(true)
```

The answer is a list of maps, something like this:

```text
==>[id:277,label:order,name:[order 1025],status:[shipped],total:[14.0]]
==>[id:333,label:order,name:[order 1032],status:[shipped],total:[18.50]]
==>[id:104,label:order,name:[order 1003],status:[shipped],total:[41.75]]
...
```

Each line is one vertex, on its own. Everything that connects it to the rest is left
out. To see what is in order 1032, you write another query, with the id `333` copied
from this one. To see who else bought the same tea, another one. Each answer is a new
list, and you join the lists in your head.

The query also hides what it assumes. `out('placed')` follows edges that point from the
customer to the order. If your application drew one of those edges the wrong way round,
that order is not in the answer. The list does not say that something is missing. It is
only shorter.

And it hides types. One of those three totals is text, not a number. Nothing in the
output says so. Only the trailing zero of `18.50` gives it away, to a reader who knows
that a `double` would print as `18.5`.

So you end up holding the graph in your head, built from the lists you asked for: which
ids belong together, which way each edge goes, what type each value has. Call it theatre
of the mind. It works for six vertices. At sixty, it fails, and quietly. You find the
problems you thought to ask about, and only those.

## What a picture shows at once

Draw the same data, and some questions answer themselves before you ask them.

- **Shape.** Clusters, chains, stars and islands show at a glance. In the Northwind
  shop, products gather around their categories and suppliers as soon as you hide the
  orders. A graph whose shape you did not expect is often a graph with a bug in it.
- **Direction.** Each edge is an arrow. Among thirty `placed` arrows from customers to
  orders, the one that points from an order to a customer stands out.
- **Orphans.** A vertex with no edges floats on its own, away from the rest.
- **Hubs.** A vertex with many edges pulls the others around it. When you focus on a
  few vertices, a small `+245` after a shipper's name says how many more neighbours it
  has, out of sight.
- **Labels.** Each label gets its own colour and shape, so a vertex with the wrong
  label is a wrong colour in a familiar place.

The viewer adds what a drawing alone cannot show. The right pane gives every value with
its exact type. The Schema view counts the types of each property, and puts a ⚠ next to
`total` when it is a `double` on 37 orders and a `string` on 3. These are not shapes,
but they come from the same idea: show what is there, and let the odd thing stand out.

## Where a picture is the wrong tool

A picture answers "how does this connect?". Many questions are not like that.

- **Totals and counts.** "How much did we sell in March?" and "Which customer has the
  most orders?" are answers, not shapes. Ask the console, or sort a column in the Table
  view.
- **Comparing values.** To find the most expensive product, a sorted table beats any
  drawing.
- **Something that is not there.** An order that has teas but no customer still sits
  among the teas. The missing edge is not drawn, because it does not exist. The question
  "which orders have no `placed` edge?" is a query:
  `g.V().hasLabel('order').not(bothE('placed'))`.
- **Huge graphs.** A drawing of fifty thousand vertices is a drawing of nothing in
  particular. The viewer loads up to 2,000 vertices by default, and 20,000 edges at most.
  Above that, you start from a search and expand from there. See
  [Work with a graph larger than the limit](../how-to/large-graphs.md).
- **Dense graphs.** When most vertices connect to most others, the picture is a web of
  lines.

The home page shows such a web. It draws 28 vertices of the Rado graph: the primes that
leave 1 when divided by 4, from 5 to 281, with two primes joined when one is a square
modulo the other. About half of all pairs are joined. Taken over all such primes, this
graph holds a copy of every countable graph. Drawn whole, it has no shape to see. What
makes it readable is what the viewer does with any dense graph: select one vertex, and
let everything not joined to it fade.

## How the parts fit together

The viewer does not make you choose between a picture and a list. It has several views
of the same loaded graph, and one selection that they share.

- **Search** (++slash++) finds vertices and edges by label, id or any value, such as
  `total:>40` or `status:=shipped`. Choosing a hit selects it on the canvas.
- **The canvas**, in the Graph view, draws what is loaded. Focus narrows it to the part
  you are reading, and **Expand** adds to that part.
- **The Table view** lists one label as rows. Click a row, and the right pane shows it, as
  on the canvas.
- **The Schema view** draws the labels instead of the elements, with their counts, their
  property types and their connections. It shows the shape of the data, rather than the
  data.
- **The console** runs Gremlin, for the questions that need a query.
  **Show 2 vertices on the graph** under its results puts the answer on the canvas.

The **History** panel ties them together in time: it lists what changed, while you
watch, with the old and the new value.

Each view hands over to the others. A warning in the Schema view leads to the elements
that have the problem. A console answer becomes a picture. A row in the history leads
to the element, or to how it was before it was removed.

## The loop for application developers

If you write an application that writes to a graph, you probably test it like this: run
it, then write queries to check what it wrote. The queries find what you expected to go
wrong. The viewer is built for the other kind of bug.

The loop goes like this:

1. **Run the viewer next to your development database.** Leave it open on a second
   screen.
2. **Run your application, or a test.** Its writes appear within about three seconds,
   with a green halo for new elements and a blue one for changed ones. The History panel
   lists each change, such as `status: paid → shipped`. It also notices when your code
   writes a value it did not change: `written again, with the same values`. See
   [How the viewer stays live](live.md).
3. **Look at the shape.** The Schema view shows connections that should not exist, such
   as `order placed → customer` next to `customer placed → order`, and properties with
   mixed types.
4. **Fix it.** Fix the code, and run it again. Or fix the data in place, in the editor,
   which keeps every type exact. Ask the console what the picture cannot show.
5. **Check the history.** Your own fixes are tagged **you**. Everything else was written
   by your application. **Save as file** keeps the record for the bug report.

When the data is right, **Export schema** in the Schema view saves its shape, and
**Generate test data…** fills a graph with made-up elements that fit it.

[Find and fix what your app wrote](../tutorials/debug-your-app.md) walks through this
loop on the tea shop's data, with three real bugs to find.

## Related

- [Explore your first graph](../tutorials/first-look.md): the views, one by one, on a
  real graph.
- [Find and fix what your app wrote](../tutorials/debug-your-app.md): the debugging loop
  in practice.
- [Watch your application write](../how-to/watch-app.md): set up the loop for your own
  application.
- [See the shape of your data](../how-to/schema.md): what the Schema view shows.
- [Make a busy graph readable](../how-to/readable.md): hide, focus and arrange.
- [Run Gremlin in the console](../how-to/console.md): for the questions a picture cannot
  answer.
- [Fill a graph with test data](../how-to/test-data.md): a graph that fits your schema.
- [Limits and timings](../reference/limits.md): how much the viewer loads at once.
