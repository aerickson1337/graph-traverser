---
description: Open the viewer to other machines on your network, choose what they may do, and accept a host name with a dot in it.
---

# Share it on your network

Use this guide when colleagues on your network should open the viewer from their own
machines. By default the viewer accepts connections from its own machine only.

!!! danger "There is no login"
    Share the viewer only on a network that you trust. Anyone who can reach its port can
    read the whole graph and change it. With the default console, `-console groovy`,
    they can also run any program on the Gremlin Server.

## Before you start

- The viewer works on its own machine. See [Install graph-traverser](install.md) or
  [Run it with Docker](docker.md).
- The firewall of that machine lets other machines reach the port, `8183` by default.

## Choose what the others may do

Pick one of these settings. You give it when you start the viewer, below.

| Setting | The others can | Use it when |
|---|---|---|
| `-read-only` | read the graph. They cannot change it, and the console is off. | They only look. |
| `-console traversals` | read and change the graph, and run Gremlin traversals in the console. | They edit, and you do not want them to run code on the server. |
| none (`-console groovy`) | do all of that, and run any Groovy script on the Gremlin Server. | Only people who may already run code on the server can reach it. |

Even with `-console traversals`, a traversal such as `g.io(…)` reads and writes files on
the Gremlin Server. And any user who may edit can delete the whole graph. Make a backup
first: see [Back up and restore a graph](backup.md).

## Listen on the network

=== "The binary"

    1. Start the viewer on every address of the machine, with your setting from the table above:

        ```sh
        graph-traverser -url ws://localhost:8182/gremlin -listen 0.0.0.0:8183 -console traversals
        ```

    `0.0.0.0` makes the viewer listen on every network of the machine, for IPv4 and
    IPv6. To use one network only, give its address, such as `-listen 192.168.1.20:8183`.

=== "Docker Compose"

    These steps use the `docker-compose.yml` of the repository. In your own Compose file,
    publish the port as that file does: `"${GRAPH_TRAVERSER_BIND:-127.0.0.1}:8183:8183"`.

    1. Create a file `.env` in the directory of `docker-compose.yml`, with this line:

        ```sh
        GRAPH_TRAVERSER_BIND=0.0.0.0
        ```

    2. For a read-only viewer, add this line to `.env`:

        ```sh
        GRAPH_TRAVERSER_READ_ONLY=true
        ```

    3. For `-console traversals`, add this line to the `environment` of the
       `graph-traverser` service in `docker-compose.yml`:

        ```yaml
              GRAPH_TRAVERSER_CONSOLE: traversals
        ```

    4. Create the containers again:

        ```sh
        docker compose up -d
        ```

    Docker then publishes the port on every IPv4 address of the machine, and on no IPv6
    address. The repository's `docker-compose.yml` reads only `GRAPH_TRAVERSER_BIND`,
    `GRAPH_TRAVERSER_ALLOW_HOST` and `GRAPH_TRAVERSER_READ_ONLY` from `.env`. That is
    why the console needs step 3 here.

## Find the address of the machine

=== "Linux"

    ```sh
    hostname -I
    ```

=== "macOS"

    ```sh
    ipconfig getifaddr en0
    ```

    `en0` is often the Wi-Fi. For a wired network, try `en1`.

=== "Windows"

    ```powershell
    ipconfig
    ```

    Use the `IPv4 Address` of the network that the others are on.

The others open `http://` and that address, with `:8183`, such as
<http://192.168.1.20:8183>.

## Accept a host name with a dot

The others can always use the IP address, a name without a dot, such as `http://box:8183`,
and a name that ends in `.localhost`. The viewer refuses every other name, such as
`box.example.lan` or `box.local`, until you allow it.

1. Allow the name. To allow more than one, separate them with commas.

    === "The binary"

        ```sh
        graph-traverser -url ws://localhost:8182/gremlin -listen 0.0.0.0:8183 -console traversals \
          -allow-host box.example.lan,box.local
        ```

    === "Docker Compose"

        Add this line to `.env`, then run `docker compose up -d` again:

        ```sh
        GRAPH_TRAVERSER_ALLOW_HOST=box.example.lan,box.local
        ```

This check stops DNS rebinding. In that attack, a web page points a domain of its own at
the address of your viewer. A visitor's browser then sends the page's requests to the
viewer, as if they came from the same site. The viewer has no login to stop them, so it
checks the name instead. A name without a dot, or an IP address, cannot be registered by
an outsider. [Security without a login](../explanation/security.md) explains this in
full.

!!! warning
    Do not use `-allow-host '*'` here. It accepts every name, which disables the check.
    Use it only behind a proxy that checks the name itself, as
    [the demo](public-demo.md) does.

## Check the result

1. On another machine, ask the viewer for its connection:

    ```sh
    curl -s http://192.168.1.20:8183/api/info
    ```

    The answer contains `"connected":true`. With `-read-only`, it also contains
    `"readOnly":true` and `"console":"off"`.

2. On that machine, open the viewer by name, if you allowed one:
   <http://box.example.lan:8183>.

## If something goes wrong

| Problem | Cause | Fix |
|---|---|---|
| The other machine gets no answer, or `connection refused` | The viewer still listens on `127.0.0.1`. | Read the `open=` address in the viewer's output. For Compose, check that `.env` is next to `docker-compose.yml`. |
| The other machine waits, then gives up | The firewall blocks the port. | Allow TCP port `8183` in the firewall of the viewer's machine. |
| The page says `host "box.example.lan" is not allowed: start graph-traverser with -allow-host to accept it` | The name has a dot, and is not allowed. | Add it with `-allow-host`, as in [Accept a host name with a dot](#accept-a-host-name-with-a-dot). |
| The console still runs Groovy in Compose | `GRAPH_TRAVERSER_CONSOLE` is in `.env` only, which the repository's file does not read. | Add it to the service's `environment`, as in [Listen on the network](#listen-on-the-network). |
| A change in `.env` has no effect | The containers were not created again. | Run `docker compose up -d`. |

## Related

- [Run it with Docker](docker.md)
- [Put a demo on the internet](public-demo.md): with a password and HTTPS.
- [Give each user their own permissions](embed-permissions.md): a login, in your own Go program.
- [Security without a login](../explanation/security.md)
- [Command line and environment](../reference/options.md)
