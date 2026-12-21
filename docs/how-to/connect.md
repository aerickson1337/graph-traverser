---
description: Point the viewer at your Gremlin server, with another traversal source, a login, TLS and a longer query timeout, and check that it is connected.
---

# Connect to your Gremlin server

Use this guide when the viewer must reach a Gremlin server that is not at
`ws://localhost:8182/gremlin`, or one that needs a traversal source, a login or TLS. For
Amazon Neptune with IAM authentication, use [Connect to Amazon Neptune](neptune.md)
instead.

## Before you start

- [Install graph-traverser](install.md).
- Know the address of the Gremlin endpoint: its host, its port, and its path. A Gremlin
  Server uses port `8182` and the path `/gremlin` unless its configuration says
  otherwise.

## Connect

1. Start the viewer with the address of the endpoint:

    ```sh
    graph-traverser -url ws://db.example.com:8182/gremlin
    ```

2. Open <http://localhost:8183>.

The viewer serves the page on `127.0.0.1:8183`. To use another port, add
`-listen 127.0.0.1:9000`. Each flag also has an environment variable: `-url` is
`GRAPH_TRAVERSER_URL`. A flag on the command line wins over its variable.

The viewer completes the address that you give it:

| You give `-url` | The viewer connects to |
|---|---|
| `ws://db:8182/gremlin` | `ws://db:8182/gremlin` |
| `wss://db:8182/gremlin` | `wss://db:8182/gremlin`, with TLS |
| `db:8182` | `ws://db:8182/gremlin` |
| `http://db:8182` | `ws://db:8182/gremlin` |
| `https://db:8182` | `wss://db:8182/gremlin` |
| `wss://db:8182/custom` | `wss://db:8182/custom` |
| `db` | `ws://db:8182/gremlin` |
| `ws://db` | `ws://db/gremlin`, on port 80: with a scheme, the port is that of the scheme. |
| nothing | `ws://localhost:8182/gremlin` |

Any other scheme stops the viewer with `-url must start with ws:// or wss://`.

## Use another traversal source

A Gremlin Server can hold several graphs, each with its own traversal source. The viewer
uses `g` unless you say otherwise.

1. Find the name of the traversal source in the server's configuration, or ask its
   owner.
2. Start the viewer with that name:

    ```sh
    graph-traverser -url ws://db.example.com:8182/gremlin -source northwind
    ```

The top bar shows the name of the source before the address of the server.

## Log in to the server

If the server asks for a user name and password, the viewer sends them with SASL PLAIN.
The user name is a flag. The password has no flag, because other users of the machine
can see the flags of a process. Give the password in `GRAPH_TRAVERSER_PASSWORD`.

=== "Linux and macOS"

    1. Read the password into the variable, without echo. Type it, then press ++enter++.

        ```sh
        read -rs GRAPH_TRAVERSER_PASSWORD
        ```

    2. Export the variable:

        ```sh
        export GRAPH_TRAVERSER_PASSWORD
        ```

    3. Start the viewer with the user name:

        ```sh
        graph-traverser -url wss://db.example.com:8182/gremlin -username viewer
        ```

=== "Windows"

    Use PowerShell 7.

    1. Read the password into the variable:

        ```powershell
        $env:GRAPH_TRAVERSER_PASSWORD = Read-Host "Password" -MaskInput
        ```

    2. Start the viewer with the user name:

        ```powershell
        graph-traverser -url wss://db.example.com:8182/gremlin -username viewer
        ```

!!! warning
    Use `wss://` when you send a password. With `ws://`, SASL PLAIN sends the password
    as plain text over the network.

The viewer never shows the password. The top bar and `/api/info` show the address
without the user part.

## Use TLS

1. Give a `wss://` address:

    ```sh
    graph-traverser -url wss://db.example.com:8182/gremlin
    ```

A certificate from a public certificate authority works as it is. The binary uses the
certificates of the system, and the Docker image has its own list.

If the server has a self-signed certificate, or one from your own authority, trust that
authority. On Linux and in the Docker image, put its certificate in a PEM file, and name
the file in `SSL_CERT_FILE`:

```sh
SSL_CERT_FILE=/etc/ssl/my-ca.pem graph-traverser -url wss://db.example.com:8182/gremlin
```

That file then replaces the system's list for the viewer. On macOS and Windows, add the
authority to the system's certificates.

As a last resort, `-skip-tls-verify` accepts any certificate:

```sh
graph-traverser -url wss://db.internal:8182/gremlin -skip-tls-verify
```

!!! danger
    Use `-skip-tls-verify` only on a network that you trust. The viewer then accepts any
    certificate. Another machine can pose as the server, and read the password and every
    query.

## Give queries more time

A query that runs longer than the query timeout, 30 seconds by default, stops with an
error. For a large or slow graph, give it more time:

1. Start the viewer with a longer timeout:

    ```sh
    graph-traverser -url ws://db.example.com:8182/gremlin -query-timeout 2m
    ```

The value is a Go duration, such as `45s`, `2m` or `1m30s`. The Gremlin server can have
a limit of its own, `evaluationTimeout` in its configuration. If it is shorter, raise it
there too.

## Check the result

1. Look at the top left corner of the page. A green dot and the address of the server
   mean that the viewer reads the graph.
2. Ask the viewer for its connection:

    ```sh
    curl -s http://127.0.0.1:8183/api/info
    ```

    The answer contains `"connected":true`. With `false`, the field `"error"` says why.

## While the server is down

The viewer does not need the server to start. It connects on the first request, and
again each time the connection breaks.

While it cannot read the graph, the dot in the top left corner is a hollow red ring. A
banner says **Cannot read the graph at** and the address, then **Trying again every few
seconds.** The graph that is on the page stays there, and may be out of date. When the
server is back, the banner disappears by itself.

If the viewer itself stops, the banner says **graph-traverser itself is not answering. Is
it still running?**

## If something goes wrong

| Problem | Cause | Fix |
|---|---|---|
| The banner says `connection refused` | No server listens at that host and port. | Check the port, and that the server runs. |
| The banner says `no such host` | The host name is wrong, or this machine cannot resolve it. | Check the name, or give an IP address. |
| The banner says `The traversal source [g] for alias [g] is not configured on the server.` | The server has no source named `g`. `/api/info` still says `"connected":true`. | Give the right name with `-source`. |
| `-url ws://db.example.com` does not connect | A URL with a scheme and no port means port 80, or 443 for `wss://`. | Give the port: `-url ws://db.example.com:8182`. |
| The banner mentions a certificate | The server's certificate is self-signed, or from an authority that the viewer does not know. | Trust the authority, as in [Use TLS](#use-tls). |
| The banner mentions authentication | The user name or password is wrong, or `GRAPH_TRAVERSER_PASSWORD` is not exported. | Check both. Run `export GRAPH_TRAVERSER_PASSWORD` again. |
| Queries stop with `no answer from the Gremlin server after …` | The query took longer than the timeout. | Use a longer `-query-timeout`. |
| <http://localhost:8183> does not open | The viewer listens on another address or port, or it stopped. | Read the `open=` address in the viewer's output. |

## Related

- [Install graph-traverser](install.md)
- [Run it with Docker](docker.md)
- [Connect to Amazon Neptune](neptune.md)
- [Command line and environment](../reference/options.md): every flag and environment variable.
- [Limits and timings](../reference/limits.md)
- [Compatibility](../reference/compatibility.md)
