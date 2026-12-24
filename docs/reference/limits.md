# Limits and timings

Every number that limits what the viewer loads, shows or keeps, and every interval and
timeout, with where it applies and whether you can change it. Other pages link here
and do not repeat these numbers.

## How much is loaded

| What | Number | Applies to | Change it with |
|---|---|---|---|
| Vertices loaded at once | 2000 | The graph that the viewer loads. A larger graph is loaded in part, and search, **Expand** and **Focus** reach the rest. | `-limit`, `Options.Limit` |
| Edges loaded at once | 20,000 | The edges among the loaded vertices. Above it, the canvas notes that the graph has too many edges to load them all. | no |
| Neighbours added at once | 200 | **Expand**, **Focus** and a double-click on a graph larger than the vertex limit. A message says when a vertex has more. | no |
| Vertices of a view | the vertex limit, 2000 by default | A view with a time keeps the newest. The view bar says how far back it goes. | `-limit`, `Options.Limit` |
| Views from browsers, open at once | 50 different ones | Views that people saved in their browsers. Views of the viewer do not count. | no |
| Results looked at for a time | 50 | The Views tab, to suggest properties that say when | no |
| Elements looked at for a value | 2000 | The Views tab, to list values after **where** | no |
| Values in the list | 500 | With more, the list becomes a box that searches the graph while you type | no |
| Values shown under that box | 50 | Type more to narrow them down | no |
| Elements looked at for the schema | the vertex limit, 2000 by default | The first elements of each label, for their properties. The counts are exact. | `-limit`, `Options.Limit` |

## Search and lists

| What | Number | Applies to | Change it with |
|---|---|---|---|
| Hits in the search list | 8 vertices and 8 edges, 16 together | The list under the search box. A kind with fewer hits gives its rows to the other. | no |
| Results of a search on the server | 50 vertices and 50 edges | A search of a graph larger than the vertex limit | no |
| Pause before a search on the server | 250 ms | After the last key press | no |
| Matches selected by **Show all in the graph** | 500 | With more matches, they are shown but not selected. | no |
| Rows in the Table tab | 1000 | The table shows the first 1000 rows. **Export CSV** writes all of them. | no |
| Elements listed for a selection | 100 | The right pane, with several elements selected | no |
| Edges listed in each group | 200 | The **Edges** of a vertex in the right pane. A group with 12 edges or fewer starts open. | no |
| Changes listed for one element | 20 | The **History** part of the right pane, the latest ones | no |
| Mixed types listed in the left pane | 10 | The others are in the Schema tab. | no |
| Suggested properties in a new form | 12 | The most common keys of the label | no |
| Characters of a caption | 28 | A longer value shows its first 27 and `…`. | no |
| Characters of an id in a caption | 12 | A longer id shows its first 8 and `…`. | no |

## Console

| What | Number | Applies to | Change it with |
|---|---|---|---|
| Results of a query | 1000 | The results that the server sends back. The console says how many there were in all. | no |
| Queries remembered | 100 | The queries that ++up++ and ++down++ bring back, kept in the browser | no |
| Earlier queries in the menu | 12 | The **Earlier** group of the menu of queries | no |
| Keys for a table of results | 30 | Results that are all maps, with 30 keys or fewer, show as a table. | no |

## History

| What | Number | Applies to | Change it with |
|---|---|---|---|
| Changes kept | 5000 | The history of the page. The oldest go first. | no |
| Rows in the History panel | 300 | The panel says how many more there are. | no |
| Time without a read that counts as not watched | 10 s | The striped times on the strip of the History panel | no |
| Columns of the strip | 10 px each | The strip of the History panel | no |

## Requests and files

| What | Number | Applies to | Change it with |
|---|---|---|---|
| JSON body of a request | 4 MiB | Every `POST` of the API, and a schema file | no |
| GraphSON file to import | 256 MiB | **Import** | no |
| Elements written in each traversal | 25 | **Import** and **Generate test data…** | no |
| Ids checked in each traversal | 500 | **Import** without new ids, which checks first that no id is in use | no |
| Vertices made by **Generate test data…** | from 1 for each label to 20,000 | The **Vertices** box. It starts at the number of vertices in the schema, kept between 50 and 100. | no |
| Edges made by **Generate test data…** | 20,000 | More would refuse the request. | no |
| Dates made by **Generate test data…** | the last 2 years | Every made-up `date` value | no |

## Timings

| What | Time | Applies to | Change it with |
|---|---|---|---|
| Reads of the whole graph, or of a view | 3 s after the last one | One read on the server serves every browser that has the same open. | no |
| Rest after a slow read | 9 times as long as the read, 30 s at most | A read that took longer than about 0.3 s. **↻** and your own changes do not wait for it. | no |
| Request held for a change | 25 s | What the browser asks for, with `wait=25` | no |
| Longest a request is held | 30 s | Any `wait` on `/api/graph` | no |
| Time between two reads in the browser | at least 1 s | With **Live** on, also when the graph changes all the time | no |
| Reads stop | after 1 min | When no browser asked for the graph in that time | no |
| Reads of a graph larger than the limit | every 3 s | The browser reads the loaded part again. | no |
| New tries without a connection | every 3 s | Also with **Live** off | no |
| Query timeout | 30 s | Each request to the database. The console sends it to the server too. | `-query-timeout`, `Options.Timeout` |
| Wait for an answer | the query timeout and 5 s | Then the viewer gives up. A change that was under way may still be made. | with the query timeout |
| Connection to the database | 5 s | A new WebSocket connection | no |
| Check of `/api/info` | 15 s | The test for transactions, which also says whether the database answers | no |
| Keys of unreadable values remembered | 5 min | The keys whose values the viewer reads as text | no |
| Graceful shutdown of the program | 3 s | Requests still answered after `SIGINT` or `SIGTERM` | no |
| Command after `--` | 20 s | Time after `SIGTERM`, before the viewer kills the command | no |
| Headers of a request | 10 s | The program waits this long for the headers of a request. | no |
| `healthcheck` | 3 s | The wait for `/healthz` | no |
| Health check of the Docker image | every 10 s, timeout 4 s | The `HEALTHCHECK` of the image | in your own image |

## Tries again

| What | Number | Applies to | Change it with |
|---|---|---|---|
| Edits | 3 tries | An edit of properties, when the element changed between the read and the write | no |
| Reads after a collision | 5 more tries | A read that met another write at the same moment | no |
| Reads after a broken connection | 1 more try | On a new connection. A write is never tried again. | no |
| Search for unreadable values | 4 connections | Each value that the driver cannot read can break the connection. | no |

## On the screen

| What | Number | Applies to | Change it with |
|---|---|---|---|
| Characters of a shared link | 4000 | **Share**. A longer link leaves out the selection. If it is still too long, the viewer refuses it. | no |
| Zoom of the canvas | 0.05 to 4 times | The mouse wheel and **Fit** | no |
| Zoom of **Fit** | 1.5 times at most | A few vertices do not fill the screen. | no |
| Zoom to show a chosen element | at least 0.9 times | A search hit, a link or a history entry | no |
| Zoom of the schema map | 0.1 to 3 times, and 1.3 at most after a fit | The Schema tab | no |
| Straight edges | above 3000 edges | Edges are drawn straight, without curves. Selected, labelled and pointed-at edges keep their curves. | no |
| Change halo | 4 s | The green or blue ring around an element that was added or changed | no |
| Information messages | 4 s | Messages at the bottom of the page | no |
| Error messages | 15 s | Messages at the bottom of the page, in red | no |
| Rough layout first | above 1500 vertices and edges | The better layout replaces it when it is ready. | no |
| Rough layout only | above 10,000 vertices and edges | The better layout would take too long. **Auto-arrange** then only finds a place for what is new. | no |
| Places remembered | 10,000 vertices | A graph whose vertices for 90% have a place from the last visit, and about as many edges, shows without a new layout. | no |
| Note "ready" | 1.8 s | The note at the bottom of the canvas after a layout | no |
| Height of the bottom panels | 310 px at first, 170 px at least, 65% of the page at most | The splitter. The panels also stay within 60% of the window height. | the splitter |
| Bottom panels open at first | window of 1500 × 900 px or more | A smaller window starts with them folded. | **History** |
| Width of the schema pane | 380 px at first, 260 px at least | The splitter of the Schema tab | the splitter |
| Step of a splitter | 20 px | Each press of an arrow key | no |
| Narrow window | 900 px wide or less | The left pane hides, and the right pane moves under the canvas. | no |
| Connect handle | 24 px, 44 px on touch | The circle next to the selected vertex | no |
| Start of a drag of the handle | 5 px, 12 px on touch | The movement before a press becomes a drag | no |
| Drop on a vertex | 12 px | How far from the edge of a vertex a drop of the handle still counts | no |

## Related

- [Command line and environment](options.md)
- [Go package viewer](go-viewer.md)
- [Work with a graph larger than the limit](../how-to/large-graphs.md)
- [How the viewer stays live](../explanation/live.md)
- [What the history is](../explanation/history.md)
- [Keyboard and mouse](keyboard.md)
