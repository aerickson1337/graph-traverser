---
description: Let a coding agent such as Claude Code look into your graph from the terminal, see what your code wrote, and give you links to what it found.
---

# Let a coding agent see your graph

Use this guide when a coding agent helps you write or debug a program that uses a graph.
From the code alone, an agent has to guess what the graph holds. With the
[terminal commands](../reference/commands.md) of graph-traverser, it can look.

## Before you start

- Install `graph-traverser` where the agent runs its commands. See
  [Install graph-traverser](install.md).
- Have a graph that the agent may see. What it reads goes to the service that runs the
  agent, as your code does. Use a test database, not one with data of real people.

## Tell the agent about it

Add these lines to the file with the instructions of your project, such as `CLAUDE.md` or
`AGENTS.md`. Write your own address and traversal source.

```text
The graph of this project is at ws://localhost:8182/gremlin, traversal source g.
`graph-traverser schema -url ws://localhost:8182/gremlin -source g` shows what is in it.
`graph-traverser -h` lists the commands for find, check, query and changes.
```

Each command explains itself with `-h`, so the agent needs no more than this.

## Ask

Describe the problem as you would to a colleague:

- "New orders do not show up in the customer's history. Find out why."
- "Run the import test, and tell me what it changes in the graph."
- "Check the graph for bad data before I write the migration."

The agent sees what your program did, for example:

```text
$ graph-traverser changes -- ./shop place-order "Alfreds Futterkiste" Chai 5
order 1798067066

What changed in the graph:
3 added (1 contains, 1 order, 1 placed), 1 changed (1 product)
+ order 16420  name: "order 1798067066", shipName: "Alfreds Futterkiste", shipcountry: "Germany"
~ product 344  unitsInStock: 39 → 34
+ placed 16425  order 16420 → customer 1037
+ contains 16426  order 16420 → product 344  quantity: 5, unitPrice: 18.00
! order.shipcountry is a property that no order had before
! placed goes from order to customer, the wrong way round? 830 went from customer to order before
```

The lines with `!` are the two bugs of this program.

## Look along

Start the viewer on the same graph, and ask the agent for links to what it talks about.
Each opens the page at that place: `http://localhost:8183/#id=1037` shows a customer with
its orders. See [Links](../reference/links.md).

## Keep the agent from changing the graph

`query` refuses to change the graph unless the agent adds `-write`. To refuse that too, set
`GRAPH_TRAVERSER_READ_ONLY=true` where the agent runs. Both stop mistakes. They
do not stop an agent that can run any command, and your own program can still write.

To be sure, give the agent an address where nothing can go wrong: a copy of the graph, or a
database user without the right to write.

## If something goes wrong

| Problem | Cause | Fix |
|---|---|---|
| The agent does not use the commands | The instructions do not name them, or the agent started before you added them. | Start the agent again. Name the tool: "Use graph-traverser to look." |
| **cannot reach the Gremlin server** | The address is wrong, or a sandbox of the agent blocks the network. | Run `graph-traverser schema` yourself. If that works, allow the agent to reach the address. |
| `schema` shows another graph | The server has several traversal sources. | Correct `-source` in the instructions. |
| **this graph has … elements** | `changes` and `check` read the whole graph, up to 100,000 elements. | Let the agent work on a smaller test graph. |

## Related

- [Terminal commands](../reference/commands.md)
- [Links](../reference/links.md)
- [Find and fix what your app wrote](../tutorials/debug-your-app.md): the same work, by
  hand in the viewer.
- [Security without a login](../explanation/security.md)
