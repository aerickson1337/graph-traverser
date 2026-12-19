# Example datasets

The five example graphs in `examples/datasets`: where each one is served, its labels and
counts, where its data comes from, and how to get the data back as it shipped.

## Start them

```sh
cd examples/datasets
docker compose up -d --build
```

This starts one Gremlin Server with the five graphs, and one viewer for each graph. The
first start builds two images, and downloads the air routes and Northwind data into the
image of the server. Gremlin Server ships the other two.

## The graphs

| Viewer | Compose service | Traversal source | Graph | Vertices | Edges |
|---|---|---|---|---|---|
| <http://localhost:8184> | `air-routes-small` | `air_routes_small` | Air routes, small | 47 | 1,390 |
| <http://localhost:8185> | `air-routes` | `air_routes` | Air routes | 3,749 | 57,645 |
| <http://localhost:8186> | `northwind` | `northwind` | Northwind | 1,047 | 4,807 |
| <http://localhost:8187> | `grateful-dead` | `grateful_dead` | Grateful Dead | 808 | 8,049 |
| <http://localhost:8188> | `modern` | `modern` | TinkerPop's modern graph | 6 | 6 |

The air routes graph has more vertices than the vertex limit of 2000, so its viewer loads
part of it. See [Work with a graph larger than the limit](../how-to/large-graphs.md).

### Air routes, small

Airports and the routes between them, from the book *Practical Gremlin*.

| Vertex label | Count | | Edge label | Count |
|---|---|---|---|---|
| `airport` | 46 | | `route` | 1,390 |
| `version` | 1 | | | |

### Air routes

The whole air routes graph of the same book: airports, countries and continents.

| Vertex label | Count | | Edge label | Count |
|---|---|---|---|---|
| `airport` | 3,504 | | `route` | 50,637 |
| `country` | 237 | | `contains` | 7,008 |
| `continent` | 7 | | | |
| `version` | 1 | | | |

### Northwind

Microsoft's sample shop: customers, their orders, the products in them, and who supplied
and shipped them.

| Vertex label | Count |
|---|---|
| `order` | 830 |
| `customer` | 91 |
| `product` | 77 |
| `supplier` | 29 |
| `employee` | 9 |
| `category` | 8 |
| `shipper` | 3 |

| Edge label | From | To | Count |
|---|---|---|---|
| `contains` | `order` | `product` | 2,155 |
| `placed` | `customer` | `order` | 830 |
| `handled` | `employee` | `order` | 830 |
| `shipped_by` | `order` | `shipper` | 830 |
| `in_category` | `product` | `category` | 77 |
| `supplies` | `supplier` | `product` | 77 |
| `reports_to` | `employee` | `employee` | 8 |

The data comes from Microsoft's script for SQL Server, which the server reads when it
starts:

- Property keys start in lower case: `CompanyName` becomes `companyName`.
- `unitPrice` and `freight` are `bigdecimal` values with two decimals. `discount` is a
  `bigdecimal`.
- `unitsInStock`, `unitsOnOrder`, `reorderLevel` and `quantity` are `int` values.
- `discontinued` is a `bool`.
- Keys that end in `Date` are `date` values, at midnight UTC.
- The other values are `string` values.
- Ids, links and pictures of the script are left out, since the edges say the same.
- Each vertex has a `name`: the full name of an employee, `order` and the number of an
  order, and else the name of the product, category or company.
- A `contains` edge holds the `unitPrice`, `quantity` and `discount` of the order line.

### Grateful Dead

The songs of the Grateful Dead, and who wrote and sang them. `followedBy` joins two songs.
It ships with Gremlin Server.

| Vertex label | Count | | Edge label | Count |
|---|---|---|---|---|
| `song` | 584 | | `followedBy` | 7,047 |
| `artist` | 224 | | `sungBy` | 501 |
| | | | `writtenBy` | 501 |

### TinkerPop's modern graph

Four people and the two pieces of software they made, from the manual of TinkerPop. It
ships with Gremlin Server.

| Vertex label | Count | | Edge label | Count |
|---|---|---|---|---|
| `person` | 4 | | `created` | 4 |
| `software` | 2 | | `knows` | 2 |

## The server

| Setting | Value |
|---|---|
| Image | `tinkerpop/gremlin-server:3.7.4`, with the data added |
| Graphs | One `TinkerTransactionGraph` for each dataset, in memory, with `long` ids for vertices and edges |
| Serializer | GraphBinary |
| Script timeout | 15 seconds |
| Threads for queries | 8 |
| Memory | Java heap of 256 MB to 1 GB, and a limit of 1500 MB for the container |
| Port | 8182 inside the Compose network. It is not published. |

## The viewers

Each viewer runs the image built from the repository, with:

| Variable | Value |
|---|---|
| `GRAPH_TRAVERSER_URL` | `ws://gremlin-server:8182/gremlin` |
| `GRAPH_TRAVERSER_SOURCE` | the traversal source of its graph |
| `GRAPH_TRAVERSER_CAPTION` | `name,code`: airports, countries and continents have a `code`, the other vertices a `name`. |
| `GRAPH_TRAVERSER_ALLOW_HOST` | from a `.env` file next to `docker-compose.yml`, empty by default |

The ports are published on `127.0.0.1`. To publish them on another address, set
`GRAPH_TRAVERSER_BIND` in the `.env` file. See [Share it on your network](../how-to/share-lan.md).

The viewers have no login. Anyone who can open them can change the graphs, and run
scripts on the server.

## Data back as it shipped

The graphs live in memory only. Nothing is saved.

```sh
docker compose restart gremlin-server
```

This brings every graph back as it shipped. The viewers reconnect by themselves.

The server fills each graph once when it starts. A graph that someone emptied stays empty
until the next restart of the server.

## fetch.sh

`examples/datasets/fetch.sh` downloads the air routes and Northwind data into
`examples/datasets/data`, with their licenses in `data/licenses`. It checks each file
against the SHA-256 checksum that is pinned in the script, and stops if one differs.

The build of the server image runs it, so you do not need to. Run it yourself to serve
the data from another Gremlin Server. In the image, the data is in `/datasets`, and the
licenses in `/datasets/licenses`.

## Licenses

The datasets belong to their authors, and are not part of the repository.

| Dataset | License | Source |
|---|---|---|
| Air routes, small and whole | Apache 2.0 | The `krlawrence/graph` repository of *Practical Gremlin* |
| Northwind | MIT, Microsoft | The `microsoft/sql-server-samples` repository |
| Grateful Dead | Apache 2.0 | Ships with Gremlin Server |
| TinkerPop's modern graph | Apache 2.0 | Ships with Gremlin Server |

## On the internet

The `demo/` directory puts these graphs on the internet behind a password, with the same
Gremlin Server. See [Put a demo on the internet](../how-to/public-demo.md).

## Related

- [Explore your first graph](../tutorials/first-look.md)
- [Change a graph and watch it happen](../tutorials/edit-and-watch.md)
- [Run it with Docker](../how-to/docker.md)
- [Share it on your network](../how-to/share-lan.md)
- [Put a demo on the internet](../how-to/public-demo.md)
- [Command line and environment](options.md)
