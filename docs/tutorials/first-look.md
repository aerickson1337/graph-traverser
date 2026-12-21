---
description: Start the example graphs, then go from a cloud of a thousand vertices to one customer's order and what it holds.
---

# Explore your first graph

<span class="gt-level gt-level--1" title="Level: first steps"><i></i><i></i><i></i></span> About 20 minutes

In this tutorial we start the viewer next to a real graph, Microsoft's **Northwind**
shop: customers, their orders, the products in them, and who supplied them. We begin
with the whole graph, a cloud of more than a thousand vertices, and end with one order,
its products and its shipper. On the way you will meet each part of the screen.

<figure class="gt-shot">
  <video class="only-light" src="../assets/clips/first-look-light.webm" poster="../../assets/clips/first-look-light.webp" preload="none" loop muted playsinline aria-label="A search for alfreds selects a customer. A double-click shows the customer and its six orders. Expand adds an order's products, employee and shipper. Show all brings back the whole graph, and Back returns to the customer and its orders."></video>
  <video class="only-dark" src="../assets/clips/first-look-dark.webm" poster="../../assets/clips/first-look-dark.webp" preload="none" loop muted playsinline aria-label="A search for alfreds selects a customer. A double-click shows the customer and its six orders. Expand adds an order's products, employee and shipper. Show all brings back the whole graph, and Back returns to the customer and its orders."></video>
  <figcaption>Where we are going: find a customer, focus on it, expand one of its orders, show everything, and step back.</figcaption>
</figure>

## Before you start

You need:

- [Docker](https://docs.docker.com/get-docker/) with Compose, and about 2 GB of free memory.
- [git](https://git-scm.com/).
- A browser. Any current one works.

You do not need to know Gremlin. Nothing in this tutorial changes the graph.

## 1. Start the example graphs

The repository has a Compose file that starts a Gremlin Server with five example
graphs, and one viewer for each. Get the repository, and start them:

```sh
git clone https://github.com/aerickson1337/graph-traverser.git
cd graph-traverser/examples/datasets
docker compose up -d --build
```

The first start builds two images and downloads the datasets. That takes a few minutes.
Later starts take seconds.

Open <http://localhost:8186>. That is the viewer of the Northwind graph.

!!! success "Check"
    For a moment the canvas says **Loading the graph…**, then **Arranging 1,047
    vertices…**. Then the vertices settle into a round cloud, and a note at the bottom
    says **✓ 1,047 vertices and 4,807 edges, ready**.

    If the page does not open, run `docker compose ps` in the same directory. Every
    service must be `running`. If the top left corner shows a hollow red ring, the
    database is still starting: wait a minute.

<figure class="gt-shot" markdown="span">
  ![The viewer with the whole Northwind graph: a round cloud of small orange squares, with the other labels inside it. The labels are listed on the left, and a short help is on the right.](../assets/shots/first-look-whole-light.webp#only-light){ width="1280" height="800" loading=lazy }
  ![The viewer with the whole Northwind graph: a round cloud of small orange squares, with the other labels inside it. The labels are listed on the left, and a short help is on the right.](../assets/shots/first-look-whole-dark.webp#only-dark){ width="1280" height="800" loading=lazy }
  <figcaption>The whole graph. Each label has its own colour and shape: orders are orange squares, customers purple squares, products green circles.</figcaption>
</figure>

## 2. Read the screen

Take a moment to look around. The screen has five parts:

- **The top bar.** On the left, the graph you are connected to, with a green dot. In
  the middle, the search. On the right, the three views: **Graph**, **Table** and
  **Schema**.
- **The left pane** lists the labels of the graph and how many elements have each. There
  are 830 orders, 91 customers and 77 products.
- **The canvas** in the middle draws the graph. Above it are the tools: **Expand**,
  **Arrange**, **Fit**, **Back** and others.
- **The right pane** shows what you select. With nothing selected, it shows a short
  help.
- **The bottom panels**, **History** and **Console**. On a small window they are folded
  to one line, which says **Nothing has changed since this page was opened.** The
  history lists changes to the graph as they happen.

A thousand vertices are too many to read. The orders are most of them, so let us take
them away for a moment.

In the left pane, clear the checkbox next to **order**.

<figure class="gt-shot" markdown="span">
  ![The same graph without its orders: small clusters of products around their categories and suppliers, and customers and employees scattered around them.](../assets/shots/first-look-no-orders-light.webp#only-light){ width="1280" height="800" loading=lazy }
  ![The same graph without its orders: small clusters of products around their categories and suppliers, and customers and employees scattered around them.](../assets/shots/first-look-no-orders-dark.webp#only-dark){ width="1280" height="800" loading=lazy }
  <figcaption>Without the orders, the rest of the shop shows: products gather around their categories and suppliers.</figcaption>
</figure>

The orders are not deleted. They are only hidden from the canvas. Select the checkbox
next to **order** again to bring them back.

## 3. Find a customer

Press ++slash++. The cursor goes to the search box. Type `alfreds`.

<figure class="gt-shot" markdown="span">
  ![The search box with alfreds typed, and below it two hits: the customer Alfreds Futterkiste, and order 10643, whose shipName matched.](../assets/shots/first-look-search-light.webp#only-light){ loading=lazy }
  ![The search box with alfreds typed, and below it two hits: the customer Alfreds Futterkiste, and order 10643, whose shipName matched.](../assets/shots/first-look-search-dark.webp#only-dark){ loading=lazy }
  <figcaption>Each hit shows its label. When the match is not in its caption, the property that matched is on the right.</figcaption>
</figure>

The search looks in labels, ids, and the names and values of every property. It found
the customer **Alfreds Futterkiste**, because its name contains "alfreds", and an order
shipped to that name. The customer is first. Press ++enter++ to choose it.

The canvas centres on the customer and selects it. The right pane now shows the
customer: its id, its label, and each property with its type.

<figure class="gt-shot gt-shot--narrow" markdown="span">
  ![The right pane for Alfreds Futterkiste: id 1037 of type long, label customer, a row of action buttons, and properties such as address, city and companyName, each of type string.](../assets/shots/first-look-selected-light.webp#only-light){ loading=lazy }
  ![The right pane for Alfreds Futterkiste: id 1037 of type long, label customer, a row of action buttons, and properties such as address, city and companyName, each of type string.](../assets/shots/first-look-selected-dark.webp#only-dark){ loading=lazy }
  <figcaption>The right pane. Every value shows its exact Gremlin type, here <code>string</code>, and the id is a <code>long</code>.</figcaption>
</figure>

## 4. Focus on the customer

The customer is still lost in the cloud. Double-click it.

Now the canvas shows only the customer and its neighbours: six orders, each joined to
it by a `placed` edge. A note above the canvas says **Showing 7 of 1,047 loaded
vertices.** The rest of the graph is still loaded. It is out of sight.

<figure class="gt-shot" markdown="span">
  ![Alfreds Futterkiste in the middle, with six orders around it, each joined by an arrow labelled placed. Each order has a small +4 or +5 after its name.](../assets/shots/first-look-focus-light.webp#only-light){ width="1280" height="800" loading=lazy }
  ![Alfreds Futterkiste in the middle, with six orders around it, each joined by an arrow labelled placed. Each order has a small +4 or +5 after its name.](../assets/shots/first-look-focus-dark.webp#only-dark){ width="1280" height="800" loading=lazy }
  <figcaption>After a double-click: the customer and its orders. The arrows point from the customer to each order.</figcaption>
</figure>

Look at the small numbers after each order: **order 10643 +5**. They say how many more
neighbours that order has, which the canvas does not show yet.

## 5. Open an order

Click **order 10643**. The right pane shows the order.

<figure class="gt-shot gt-shot--narrow" markdown="span">
  ![The right pane for order 10643: freight 29.46 of type bigdecimal, orderDate and requiredDate of type date, and shipping details of type string.](../assets/shots/first-look-order-light.webp#only-light){ loading=lazy }
  ![The right pane for order 10643: freight 29.46 of type bigdecimal, orderDate and requiredDate of type date, and shipping details of type string.](../assets/shots/first-look-order-dark.webp#only-dark){ loading=lazy }
  <figcaption>The order's properties. <code>freight</code> is a <code>bigdecimal</code>, and the dates are <code>date</code> values, shown in UTC.</figcaption>
</figure>

Notice the types. `freight` is a `bigdecimal`, not a `double`, so `29.46` is stored
exactly. `orderDate` is a real date, not text. The viewer shows the type each value
has in the database, and keeps it when you edit.

Scroll down the right pane. Under **Edges**, the order lists what it is joined to:
products under `contains →`, its customer under `← placed`, and more.

## 6. Expand the order

With the order still selected, press ++e++, or click **Expand** above the canvas.

The order's five other neighbours join the picture: three products, the employee
Michael Suyama, who handled it, and the shipper Speedy Express.

<figure class="gt-shot" markdown="span">
  ![Order 10643 selected, with its products Chartreuse verte, Spegesild and Rössle Sauerkraut, the employee Michael Suyama and the shipper Speedy Express around it. The customer and its other orders are faded.](../assets/shots/first-look-expand-light.webp#only-light){ width="1280" height="800" loading=lazy }
  ![Order 10643 selected, with its products Chartreuse verte, Spegesild and Rössle Sauerkraut, the employee Michael Suyama and the shipper Speedy Express around it. The customer and its other orders are faded.](../assets/shots/first-look-expand-dark.webp#only-dark){ width="1280" height="800" loading=lazy }
  <figcaption>After Expand. The selected order's own edges are drawn dark, and what is not joined to it fades.</figcaption>
</figure>

**Speedy Express +245** has shipped 245 more orders. You could expand it too, but that
would bring 245 orders back into view. Instead, let us go back.

## 7. Show everything, then step back

Press ++s++, the key of **Show all**. The whole graph is back, and each vertex is where
it was before you focused.

Now press ++b++, the key of **Back**. The canvas shows the customer, its orders and
the order's neighbours again: what it showed before **Show all**.

**Back** remembers each time the canvas was narrowed or widened, by **Focus**, a
double-click, **Expand**, **Hide**, **Show all** and other ways. Press ++b++ once more, and
the canvas is as it was before you expanded the order.

Press ++s++ again to see the whole graph.

!!! success "Check"
    The note above the canvas is gone, and the cloud of 1,047 vertices is back.

## 8. Look at the same data as a table

The graph is good at connections. For comparing values, a table is better.

1. Click **Table** in the top bar.
2. On the left, click **product**.
3. Click the **unitPrice** column header twice, to sort from the most to the least
   expensive.

<figure class="gt-shot" markdown="span">
  ![The Table view with the product label chosen: 77 rows sorted by unitPrice, highest first. Côte de Blaye is the first row.](../assets/shots/first-look-table-light.webp#only-light){ width="1280" height="800" loading=lazy }
  ![The Table view with the product label chosen: 77 rows sorted by unitPrice, highest first. Côte de Blaye is the first row.](../assets/shots/first-look-table-dark.webp#only-dark){ width="1280" height="800" loading=lazy }
  <figcaption>The Table view: one label at a time, one column for each property key.</figcaption>
</figure>

Click any row, and the right pane shows that product, as on the canvas. Click **Graph**
to return to the canvas.

## What you learned

- The **left pane** lists the labels. Its checkboxes hide and show them.
- **Search** (++slash++) finds vertices and edges by any label, id or value.
- A **double-click** focuses on a vertex. **Expand** (++e++) adds the neighbours of the
  selected vertex. **Show all** (++s++) shows the whole graph again, and **Back** (++b++)
  returns to what the canvas showed before.
- The **right pane** shows every property with its exact type, and the edges of a
  vertex.
- The **Table** view lists one label as rows you can sort.

When you are done, stop the example graphs from `examples/datasets`:

```sh
docker compose down
```

The graphs live in memory only. The next `docker compose up -d` brings them back as they
shipped.

## Next

- [Change a graph and watch it happen](edit-and-watch.md): the next tutorial. You add
  vertices and edges, edit typed properties, and see each change in the history.
- [Find vertices and edges](../how-to/find.md): every way to search, such as
  `unitPrice:>50` or `country:=Germany`.
- [Follow a vertex's connections](../how-to/neighborhood.md): focus, expand and hide on
  larger graphs.
