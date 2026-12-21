---
render_macros: true
description: Run the viewer's Docker image against a Gremlin server on the host, next to one in Docker Compose, or in the same container as Gremlin Server.
---

# Run it with Docker

Use this guide to run the viewer as a container. The image is
`ghcr.io/aerickson1337/graph-traverser`, for linux/amd64 and linux/arm64, with the tags
`latest`, `{{ minor }}` and `{{ number }}`. Choose the section that fits where your Gremlin server runs:

- [On the host](#a-gremlin-server-on-the-host), outside Docker.
- [In Docker Compose](#next-to-a-gremlin-server-in-docker-compose), as another service.
- [In the same container](#in-the-same-container-as-gremlin-server), when you build the
  image of the Gremlin Server yourself.

## Before you start

- Docker, with Compose for the second way.
- A Gremlin server.

The viewer has no login. Every example below publishes its port on `127.0.0.1` only, so
only this machine can open it. To open it to other machines, read
[Share it on your network](share-lan.md) first.

## Settings

Inside the container, set the viewer with environment variables instead of flags. Each
flag has one: `GRAPH_TRAVERSER_` and the flag's name in capitals, with `_` for `-`.

| Flag | Variable |
|---|---|
| `-url` | `GRAPH_TRAVERSER_URL` |
| `-source` | `GRAPH_TRAVERSER_SOURCE` |
| `-read-only` | `GRAPH_TRAVERSER_READ_ONLY=true` |
| `-console traversals` | `GRAPH_TRAVERSER_CONSOLE=traversals` |
| `-caption name,code` | `GRAPH_TRAVERSER_CAPTION=name,code` |
| `-query-timeout 1m` | `GRAPH_TRAVERSER_QUERY_TIMEOUT=1m` |

The password has only a variable: `GRAPH_TRAVERSER_PASSWORD`. Flags after the image's
name work too, as in `docker run … ghcr.io/aerickson1337/graph-traverser -read-only`.

The image sets `GRAPH_TRAVERSER_LISTEN=0.0.0.0:8183`, because `127.0.0.1` inside a
container is out of reach from outside it.

## A Gremlin server on the host

1. Start the viewer:

    ```sh
    docker run --rm -p 127.0.0.1:8183:8183 --add-host=host.docker.internal:host-gateway \
      -e GRAPH_TRAVERSER_URL=ws://host.docker.internal:8182/gremlin \
      ghcr.io/aerickson1337/graph-traverser
    ```

2. Open <http://localhost:8183>.

`host.docker.internal` is the name of the host, as the container sees it.
`--add-host=host.docker.internal:host-gateway` makes that name work on Linux too.

On Linux, the container reaches the host through Docker's bridge, not through
`127.0.0.1`. A server that listens on `127.0.0.1` only, or a container published with
`-p 127.0.0.1:8182:8182`, is then out of reach. On Linux, use the host's network
instead:

1. Start the viewer on the host's network, on `127.0.0.1` only:

    ```sh
    docker run --rm --network host \
      -e GRAPH_TRAVERSER_LISTEN=127.0.0.1:8183 \
      -e GRAPH_TRAVERSER_URL=ws://localhost:8182/gremlin \
      ghcr.io/aerickson1337/graph-traverser
    ```

!!! warning
    Set `GRAPH_TRAVERSER_LISTEN=127.0.0.1:8183` with `--network host`. Without it, the
    image's `0.0.0.0:8183` opens the viewer to every network of the host.

## Next to a Gremlin server, in Docker Compose

1. Create a `docker-compose.yml` with both services:

    ```yaml
    services:
      gremlin-server:
        image: tinkerpop/gremlin-server:3.7.4
        ports:
          - "127.0.0.1:8182:8182"

      graph-traverser:
        image: ghcr.io/aerickson1337/graph-traverser:{{ minor }}
        environment:
          GRAPH_TRAVERSER_URL: ws://gremlin-server:8182/gremlin
        ports:
          - "127.0.0.1:8183:8183"
    ```

2. Start both:

    ```sh
    docker compose up -d
    ```

3. Open <http://localhost:8183>.

The viewer reaches the server by its service name, `gremlin-server`, on the network that
Compose makes. The `ports` of `gremlin-server` are for your own programs on the host.
The viewer does not need them. The viewer also does not need `depends_on`: it waits for
the server, and connects again when the server restarts.

To use your own service, replace `gremlin-server` in `GRAPH_TRAVERSER_URL` with its name.

## In the same container as Gremlin Server

The viewer can start Gremlin Server itself. Everything after `--` is a command that the
viewer starts next to it. It then:

- passes `SIGINT` and `SIGTERM` on to the command, as `SIGTERM`,
- stops when the command exits, with the command's exit code,
- connects to `ws://` and the container's host name, `:8182/gremlin`, if you give no
  `-url`. The official Gremlin Server image listens on the container's own address, which
  that name stands for.

The file `examples/all-in-one/Dockerfile` in the repository does this:

```dockerfile
--8<-- "examples/all-in-one/Dockerfile"
```

1. Clone the repository:

    ```sh
    git clone https://github.com/aerickson1337/graph-traverser.git
    ```

2. Build the image:

    ```sh
    docker build -t gremlin-with-viewer graph-traverser/examples/all-in-one
    ```

3. Start a container from it:

    ```sh
    docker run -d --name gremlin-with-viewer \
      -p 127.0.0.1:8182:8182 -p 127.0.0.1:8183:8183 gremlin-with-viewer
    ```

4. Open <http://localhost:8183>.

To use your own Gremlin Server configuration, add `COPY` lines for `conf/` to the
Dockerfile, and give your file in `CMD`. To stop both, run
`docker stop gremlin-with-viewer`.

## Check the result

1. Show the state of the containers:

    ```sh
    docker ps
    ```

    The viewer's image has a health check, and the all-in-one image has none. After a
    few seconds, the viewer's container is `(healthy)`. The health check runs `graph-traverser healthcheck`, which asks the
    viewer itself. It does not show whether the viewer reaches the Gremlin server.

2. Ask the viewer for its connection:

    ```sh
    curl -s http://127.0.0.1:8183/api/info
    ```

    The answer contains `"connected":true`.

## If something goes wrong

| Problem | Cause | Fix |
|---|---|---|
| The banner says `connection refused` with `host.docker.internal` | On Linux, the server on the host listens on `127.0.0.1` only. | Use `--network host`, as above. |
| The banner says `no such host` | The name in `GRAPH_TRAVERSER_URL` is not a service of the same Compose project. | Use the service's name, or put both on one Docker network. |
| <http://localhost:8183> does not open | The port is not published, or is published on another port. | Check `-p` or `ports`: the second number is `8183`. |
| The page says that a host is not allowed | You opened it under a name with a dot, such as `box.example.lan`. | Set `GRAPH_TRAVERSER_ALLOW_HOST`. See [Share it on your network](share-lan.md). |
| The container is `(unhealthy)` | The viewer does not answer on the port of `GRAPH_TRAVERSER_LISTEN`. | Read `docker logs` of the container. |
| In one container, the viewer cannot reach Gremlin Server | Your configuration binds Gremlin Server to `localhost`, or `-url` points elsewhere. | Bind it to `0.0.0.0`, or set `GRAPH_TRAVERSER_URL=ws://localhost:8182/gremlin`. |

## Related

- [Install graph-traverser](install.md)
- [Connect to your Gremlin server](connect.md)
- [Share it on your network](share-lan.md)
- [Put a demo on the internet](public-demo.md)
- [Command line and environment](../reference/options.md): every flag and environment variable.
