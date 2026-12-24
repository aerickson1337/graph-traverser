---
description: Import a shop's data written by a buggy application, then use the Schema tab, the console and the editor to find and fix wrong types, reversed edges and orphans.
---

# Find and fix what your app wrote

<span class="gt-level gt-level--3" title="Level: for developers of applications that write to a graph"><i></i><i></i><i></i></span> About 30 minutes

When an application writes to a graph, its bugs end up in the data. A number stored as
text. An edge drawn the wrong way round. An order that never got linked to its customer.
With Gremlin alone, you find these by writing queries for problems you already suspect,
and by picturing the result in your head.

In this tutorial we do it the other way round. We load the data that a small tea shop's
application wrote, look at its shape, and let the viewer point at what is wrong. There
are three bugs in it. You will find and fix all three.

<figure class="gt-shot" markdown="span">
  ![The Schema tab of the shop: product, order and customer, with two placed edges between order and customer, one in each direction. On the right, the order label has a warning sign, and the Connections table lists order placed customer 2.](../assets/shots/debug-schema-light.webp#only-light){ width="1280" height="900" loading=lazy }
  ![The Schema tab of the shop: product, order and customer, with two placed edges between order and customer, one in each direction. On the right, the order label has a warning sign, and the Connections table lists order placed customer 2.](../assets/shots/debug-schema-dark.webp#only-dark){ width="1280" height="900" loading=lazy }
  <figcaption>Two of the bugs, on one screen: a warning on <code>order</code>, and a <code>placed</code> edge that goes both ways.</figcaption>
</figure>

## Before you start

You need:

- [Docker](https://docs.docker.com/get-docker/), for the Gremlin Server.
- graph-traverser, as a binary or as its Docker image. See
  [Install graph-traverser](../how-to/install.md).
- The shop's data: [shop.json](../assets/files/shop.json). Save it somewhere you can
  find it.

This tutorial assumes you have done [Explore your first graph](first-look.md) and
[Change a graph and watch it happen](edit-and-watch.md), or know your way around the
viewer.

## 1. Start an empty database and the viewer

This is the setup you would use for your own application in development: a Gremlin
Server, and the viewer pointed at it.

Start a Gremlin Server with an empty graph, on a Docker network of its own:

```sh
docker network create shop
docker run -d --name shop-db --network shop -p 127.0.0.1:8182:8182 tinkerpop/gremlin-server:3.7.4
```

Then start the viewer. `-caption name` writes each vertex's `name` under it:

=== "Binary"

    ```sh
    graph-traverser -url ws://localhost:8182/gremlin -caption name
    ```

=== "Docker"

    ```sh
    docker run --rm --network shop -p 127.0.0.1:8183:8183 \
      -e GRAPH_TRAVERSER_URL=ws://shop-db:8182/gremlin \
      -e GRAPH_TRAVERSER_CAPTION=name \
      ghcr.io/aerickson1337/graph-traverser
    ```

    On the network, the viewer reaches the database by its container name, `shop-db`.

Open <http://localhost:8183>.

!!! success "Check"
    The canvas says **The graph is empty** and **Double-click anywhere to add a vertex,
    or import a file.** The dot at the top left is green.

<figure class="gt-shot" markdown="span">
  ![The viewer with an empty graph: the canvas says The graph is empty, Double-click anywhere to add a vertex, or import a file.](../assets/shots/debug-empty-light.webp#only-light){ width="1280" height="900" loading=lazy }
  ![The viewer with an empty graph: the canvas says The graph is empty, Double-click anywhere to add a vertex, or import a file.](../assets/shots/debug-empty-dark.webp#only-dark){ width="1280" height="900" loading=lazy }
  <figcaption>Connected, and empty.</figcaption>
</figure>

## 2. Load what the application wrote

Imagine the shop's application ran in production for a month, and you copied its graph.
Now, support has two complaints: some orders show no customer, and the revenue report
fails. Let us load the data.

1. Click **Import** in the top bar.
2. Choose `shop.json`.
3. Leave both checkboxes cleared, and click **Import**.

<figure class="gt-shot gt-shot--half" markdown="span">
  ![The Import a graph dialog: a file chooser with shop.json, and two cleared checkboxes, Delete the current graph first and Give everything new ids.](../assets/shots/debug-import-light.webp#only-light){ loading=lazy }
  ![The Import a graph dialog: a file chooser with shop.json, and two cleared checkboxes, Delete the current graph first and Give everything new ids.](../assets/shots/debug-import-dark.webp#only-dark){ loading=lazy }
  <figcaption>The import takes GraphSON 3, the format of TinkerPop's own <code>g.io()</code>.</figcaption>
</figure>

A note says **Imported 62 vertices and 114 edges**, and the graph appears: 12 customers,
40 orders and 10 teas.

<figure class="gt-shot" markdown="span">
  ![The shop graph: blue customer circles, orange order squares and green tea diamonds, joined by placed and contains edges.](../assets/shots/debug-imported-light.webp#only-light){ width="1280" height="900" loading=lazy }
  ![The shop graph: blue customer circles, orange order squares and green tea diamonds, joined by placed and contains edges.](../assets/shots/debug-imported-dark.webp#only-dark){ width="1280" height="900" loading=lazy }
  <figcaption>The shop. At this size, the bugs do not show yet.</figcaption>
</figure>

Look at the canvas for a minute. Customers `placed` orders, and orders `contains` teas.
Nothing looks wrong. That is normal: 62 vertices is already too many to check by eye.

## 3. Look at the shape of the data

Click **Schema** in the top bar.

The Schema tab draws the labels instead of the elements: one vertex for each label, and
one edge for each kind of connection. On the right it lists the labels with their
counts, and the **Connections** between them.

Two things stand out:

- The label `order` has a ⚠ next to it.
- The connections list `customer placed → order` 36 times, and `order placed →
  customer` 2 times. Customers place orders. Orders do not place customers.

Click **order** in the list on the right.

<figure class="gt-shot gt-shot--narrow" markdown="span">
  ![The order label in the Schema tab: name string, placedAt date, status string, and total listed as double (37), string (3) with a warning mixed types.](../assets/shots/debug-schema-order-light.webp#only-light){ loading=lazy }
  ![The order label in the Schema tab: name string, placedAt date, status string, and total listed as double (37), string (3) with a warning mixed types.](../assets/shots/debug-schema-order-dark.webp#only-dark){ loading=lazy }
  <figcaption>What the graph knows about <code>order</code>. One property has two types.</figcaption>
</figure>

`total` is a `double` on 37 orders, and a `string` on 3. That is the revenue report's
problem: it adds numbers, and three totals are text.

We found two of the three bugs without a single query.

## 4. Fix the totals stored as text

Click **Graph**. In the left pane, under the labels, the section **Mixed types** lists
**⚠ order.total double on 37, string on 3**.

Click it. The viewer selects the three orders whose `total` has the less common type.

<figure class="gt-shot" markdown="span">
  ![The canvas with three orders selected, order 1031, order 1032 and order 1033. The right pane says 3 vertices and lists them. The left pane shows the Mixed types link.](../assets/shots/debug-mixed-light.webp#only-light){ width="1280" height="900" loading=lazy }
  ![The canvas with three orders selected, order 1031, order 1032 and order 1033. The right pane says 3 vertices and lists them. The left pane shows the Mixed types link.](../assets/shots/debug-mixed-dark.webp#only-dark){ width="1280" height="900" loading=lazy }
  <figcaption>One click selects the three orders that need fixing.</figcaption>
</figure>

Fix the first one:

1. In the right pane, click **order 1031**.
2. Next to `total`, open the type menu, and choose `double`. The value stays `19.50`.
3. Click **Save**.

<figure class="gt-shot gt-shot--narrow" markdown="span">
  ![Order 1031 with total changed to type double and value 19.50, and the Discard and Save buttons.](../assets/shots/debug-fix-type-light.webp#only-light){ loading=lazy }
  ![Order 1031 with total changed to type double and value 19.50, and the Discard and Save buttons.](../assets/shots/debug-fix-type-dark.webp#only-dark){ loading=lazy }
  <figcaption>A change of type is an edit, even when the text stays the same.</figcaption>
</figure>

Do the same for **order 1032** and **order 1033**. To select them again, click the
**Mixed types** link in the left pane.

!!! success "Check"
    After the third save, the **Mixed types** section is gone from the left pane. In the
    Schema tab, `total` is a `double` on all 40 orders.

## 5. Find the edges that point the wrong way

The Schema tab told us that two `placed` edges go from an order to a customer. To find
which, we ask Gremlin. The console is right there.

1. If the **Console** is not open at the bottom of the screen, click **Console** in the
   top bar.
2. Type this query in the console, and press ++ctrl+enter++:

    ```groovy
    g.V().hasLabel('order').where(out('placed'))
    ```

    It finds the orders that have a `placed` edge going out.

3. Under the results, click **Show 2 vertices on the graph**.

The canvas shows only `order 1026` and `order 1027`.

Now look at one of them closely:

1. Search for `order 1026`, and choose it.
2. Click **Focus** in the right pane.

<figure class="gt-shot" markdown="span">
  ![Order 1026 in the middle, with an arrow labelled contains to the tea Darjeeling, and an arrow labelled placed pointing away from the order to the customer Gus Lindqvist. The console below shows the query and its two results.](../assets/shots/debug-reversed-light.webp#only-light){ width="1280" height="900" loading=lazy }
  ![Order 1026 in the middle, with an arrow labelled contains to the tea Darjeeling, and an arrow labelled placed pointing away from the order to the customer Gus Lindqvist. The console below shows the query and its two results.](../assets/shots/debug-reversed-dark.webp#only-dark){ width="1280" height="900" loading=lazy }
  <figcaption>The arrow gives it away: <code>placed</code> points from the order to its customer.</figcaption>
</figure>

The `placed` arrow points from the order to Gus Lindqvist. It should point the other
way. Draw the right edge:

1. With `order 1026` selected, press ++c++.
2. Click `Gus Lindqvist`. A **New edge** form opens, from the order to the customer.
3. Click **Swap direction**. Now it goes from Gus Lindqvist to the order.
4. Check that the label is `placed`, and click **Create**.

<figure class="gt-shot gt-shot--narrow" markdown="span">
  ![The New edge form after Swap direction: from Gus Lindqvist to order 1026, label placed.](../assets/shots/debug-swap-light.webp#only-light){ loading=lazy }
  ![The New edge form after Swap direction: from Gus Lindqvist to order 1026, label placed.](../assets/shots/debug-swap-dark.webp#only-dark){ loading=lazy }
  <figcaption><strong>Swap direction</strong> turns the edge round before it exists.</figcaption>
</figure>

Then remove the wrong edge:

1. Click `order 1026`. In the right pane, under **Edges**, the group **placed →**, with
   one edge, lists Gus Lindqvist.
2. Click **edge** at the end of that line. The right pane shows the edge, **from**
   `order 1026` **to** `Gus Lindqvist`.
3. Press ++delete++, and confirm with **Delete**.

Do the same for `order 1027` and its customer, Ben Okafor.

!!! success "Check"
    Run the query from this step again. The console says **0 results**. In the Schema
    tab, the connections list `customer placed → order` 38 times, and nothing else
    between the two.

## 6. Find the orders without a customer

The first complaint was that some orders show no customer. A vertex with no `placed`
edge at all does not show up in the Schema tab: it is missing a connection, not
holding a wrong one. This is a question for the console:

```groovy
g.V().hasLabel('order').not(bothE('placed'))
```

Run it, and click **Show 2 vertices on the graph**.

<figure class="gt-shot" markdown="span">
  ![The canvas shows only order 1038 and order 1040. The console lists two results.](../assets/shots/debug-orphans-light.webp#only-light){ width="1280" height="900" loading=lazy }
  ![The canvas shows only order 1038 and order 1040. The console lists two results.](../assets/shots/debug-orphans-dark.webp#only-dark){ width="1280" height="900" loading=lazy }
  <figcaption>Two orders that no customer placed.</figcaption>
</figure>

`order 1038` and `order 1040` have teas, but no customer. Nothing in the graph says who
placed them. The application crashed between writing the order and linking it. Their
customer must come from somewhere else, such as the payment records.

For now, mark them so that nobody ships them by mistake. For each of the two orders:

1. Click the order.
2. Change its `status` from `paid` to `on-hold`.
3. Click **Save**.

## 7. Check your work

Click **Schema**.

!!! success "Check"
    - `order` has no ⚠, and `total` is a `double` on all 40 orders.
    - **Connections** lists two rows: `order contains → product` 76 and
      `customer placed → order` 38.

Open the **History**. Each fix you made is there, tagged **you**, with the old and the
new value: a record of what you changed in the data, to put in the bug report.

When you are done, stop the viewer with ++ctrl+c++, and remove the database and its
network:

```sh
docker rm -f shop-db
docker network rm shop
```

## What you learned

- The **Schema** tab shows the shape of the data. It finds properties with mixed types
  and connections that should not exist, without a query.
- **Mixed types** in the left pane selects the elements to fix, in one click.
- The **console** finds what the shape cannot show, and **Show … on the graph** puts
  the answer on the canvas.
- A type is part of a value. Changing it is an edit, and **Swap direction** fixes an
  edge before it exists.

## Next

- [See the shape of your data](../how-to/schema.md): everything the Schema tab shows.
- [Watch your application write](../how-to/watch-app.md): run your application with the
  viewer open, and see each write as it happens.
- [Let a coding agent see your graph](../how-to/coding-agent.md): find the same mistakes
  from the terminal, with `check`.
- [Fill a graph with test data](../how-to/test-data.md): export the fixed schema, and
  generate data that fits it for your tests.
- [Why look at a graph](../explanation/why.md): what a picture shows that a query does
  not.
