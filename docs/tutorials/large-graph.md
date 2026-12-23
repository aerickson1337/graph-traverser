---
description: Open a graph that is too large to load whole, see what is missing from it, and make a view of one country that opens with all its routes.
---

# Cut a large graph down to size

<span class="gt-level gt-level--2" title="Level: the next step"><i></i><i></i><i></i></span> About 15 minutes

Some graphs are too large to open whole. In this tutorial we open the air routes of the
world, 3,749 vertices, and see why the first 2,000 of them are not much help. Then we make
a *view*: a named part of the graph that opens with what belongs together. Ours holds the
airports of New Zealand, and every airport that you can fly to from there.

<figure class="gt-shot" markdown="span">
  ![The view New Zealand: 73 airports, each with its code, such as AKL for Auckland. The bar above the canvas shows the name of the view.](../assets/shots/views-nz-light.webp#only-light){ width="1280" height="800" loading=lazy }
  ![The view New Zealand: 73 airports, each with its code, such as AKL for Auckland. The bar above the canvas shows the name of the view.](../assets/shots/views-nz-dark.webp#only-dark){ width="1280" height="800" loading=lazy }
  <figcaption>Where we are going: 73 airports and all the routes between them, out of 3,749 vertices.</figcaption>
</figure>

## Before you start

You need the example graphs of [Explore your first graph](first-look.md#1-start-the-example-graphs).
If you stopped them, start them again from `examples/datasets`:

```sh
docker compose up -d
```

You do not need to know Gremlin, and nothing changes the graph.

## 1. Open a graph that does not fit

Open <http://localhost:8185>. That is the viewer of the full air routes graph.

After some seconds the canvas shows a dense cloud. A note above it says **This graph is
larger than the limit of 2,000, so only part of it is loaded.**

Which part? The first 2,000 vertices that the database returned. Nobody chose them. An
airport is there, and half of the places it flies to are not. So a picture of this part
says little about any airport in it.

## 2. Choose one country

Let us ask for something that we do want to see: the airports of New Zealand.

1. Open the **Views** tab. It starts with a new view.
2. In **Start from**, choose **airport**.
3. After **where**, choose **country**. A list of the countries appears. Choose **NZ**.

The lists hold what this graph has. The view has a name already: **airport, NZ**.

## 3. Choose what comes along

An airport alone says little. We want to see where one can fly to from there.

1. In **Edges**, click **route**.
2. Click **Preview**. It says **73 vertices and 1,090 edges**, all of them airports and
   routes.
3. In **Name**, type `New Zealand`.
4. Click **Save and open**.

The view follows the `route` edges of each airport, and takes the airports at the other
end. With **All**, we would also get the country and the continent, which have edges to
every airport.

!!! success "Check"
    The canvas shows 73 airports, and a new bar above it says **View New Zealand** and
    **73 vertices**. The note about the limit is gone.

This time nothing is missing. The view has the 25 airports, the 48 that you can reach from
them, and every route between those 73.

## 4. Look around, and come back

A view is a starting point. You can leave it, and return.

1. Press ++slash++, type `code:=LHR`, and press ++enter++.

    London Heathrow is not in the view, but search looks at the whole graph. Heathrow
    appears on the canvas.

2. Find **AKL**, the code of Auckland, in the same way. Click **Focus** in the right pane.

    The canvas shows only Auckland and its neighbours.

3. Press ++b++, the key of **Back**. The other airports return, with Heathrow.
4. Press ++s++, the key of **Reset**.

!!! success "Check"
    Heathrow is gone. The canvas shows the same 73 airports as before.

## 5. See what the view is made of

Open the **Views** tab again. Your view is in the list on the left, under **Saved in this
browser**.

<figure class="gt-shot" markdown="span">
  ![The Views tab. On the left, New Zealand under Saved in this browser. On the right, what it is made of: airports whose country is NZ, and the edges with the label route.](../assets/shots/views-about-light.webp#only-light){ width="1280" height="800" loading=lazy }
  ![The Views tab. On the left, New Zealand under Saved in this browser. On the right, what it is made of: airports whose country is NZ, and the edges with the label route.](../assets/shots/views-about-dark.webp#only-dark){ width="1280" height="800" loading=lazy }
  <figcaption>What it starts from, and which edges it follows from there.</figcaption>
</figure>

Try the difference that the edges make:

1. In **Edges**, click **None**.
2. Click **Save and open**.

Now there are 25 airports, and only the domestic routes. Do the same again with
**route** to bring the others back.

Reload the page. It opens with your view: the browser remembers the view, and that it was
open. To see the first 2,000 vertices again, choose **Whole graph** in the view bar.

## What you learned

- Above the limit, the viewer loads an arbitrary part of the graph.
- A **view** loads what belongs together: what it **starts from**, and what is at the
  other end of its **edges**.
- The **Views** tab makes one from lists, for your browser only.
- Search still reaches the whole graph, and **Reset** (++s++) returns to the view.

When you are done, stop the example graphs from `examples/datasets`:

```sh
docker compose down
```

## Next

- [Open only the part you need](../how-to/views.md): limit a view to the last day or month,
  and offer views to everyone who uses your viewer.
- [Work with a graph larger than the limit](../how-to/large-graphs.md): search and expand
  without a view.
