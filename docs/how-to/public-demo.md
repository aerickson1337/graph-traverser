---
description: Put the five example graphs on a server on the internet, behind one password and HTTPS, and keep the demo running.
---

# Put a demo on the internet

Use this guide to let people try graph-traverser, with nothing to install. The `demo/`
directory of the repository puts the five example graphs on a server, each in a viewer
of its own, behind one user name and password. Caddy serves them over HTTPS, and gets
the certificate by itself.

!!! danger "Never put private data in the demo"
    Everyone who has the password can read, change and delete everything in the graphs.
    The password keeps strangers and bots out, not the people you give it to.

## Before you start

- A server on the internet with Docker and Docker Compose, and about 2 GB of free
  memory.
- A domain name that points to the server, such as `demo.example.com`.
- Ports 80 and 443 open in the server's firewall. Caddy needs port 80 to get the
  certificate. If another web server uses these ports already, see
  [Behind another web server](#behind-another-web-server).
- git, on the machine that has the repository.

## Deploy

1. On your machine, in the repository, copy the last commit to the server:

    ```sh
    git archive HEAD | ssh you@server 'mkdir -p graph-traverser && tar x -C graph-traverser'
    ```

    If the server can clone the repository, `git clone` there works too.

2. On the server, go to the demo's directory:

    ```sh
    cd graph-traverser/demo
    ```

3. Copy the example settings:

    ```sh
    cp .env.example .env
    ```

4. In `.env`, set `DEMO_SITE` to your domain name.
5. In `.env`, set `DEMO_PASSWORD`. Put the password in single quotes.
6. Build the images, and start the demo:

    ```sh
    docker compose up -d --build
    ```

    The first build downloads the datasets into the image of the database, with their
    licenses in `/datasets/licenses`. That takes a few minutes.

7. Open `https://` and your domain.
8. Log in with the user name `demo` and your password.

The settings in `.env`:

| Variable | Default | What it does |
|---|---|---|
| `DEMO_SITE` | none, required | The domain name. Caddy gets a certificate for it. |
| `DEMO_USER` | `demo` | The user name of the login. |
| `DEMO_PASSWORD` | none, required | The password of the login. Caddy compares with its hash. Whoever may read `.env` or run `docker inspect` on the server can read the password itself. |
| `DEMO_RESET_HOURS` | `24` | How often the graphs go back to the original data. |
| `DEMO_CPUS` | `1.5` | How many processor cores the database may use. |
| `DEMO_VERSION` | `dev` | The tag of the images, which `/northwind/api/info` reports as the version. |
| `DEMO_HTTP`, `DEMO_HTTPS` | `80`, `443` | The ports on the server. Change them only if another program uses them. |
| `COMPOSE_FILE`, `DEMO_PORT` | none | For a demo behind another web server. |

!!! warning
    Do not set `DEMO_SITE` to `:80`. The demo then serves plain HTTP, and the network can
    read the password.

## Behind another web server

Use this when a web server on the same machine already has ports 80 and 443, the domain
and its certificate. The demo then serves plain HTTP on `127.0.0.1`, at one port, and
publishes nothing else. Caddy still asks for the password.

1. In `.env`, remove the lines `DEMO_SITE`, `DEMO_HTTP` and `DEMO_HTTPS`.
2. In `.env`, add these lines. Choose a free port for `DEMO_PORT`.

    ```sh
    COMPOSE_FILE=docker-compose.yml:behind-proxy.yml
    DEMO_PORT=8101
    ```

3. Start the demo:

    ```sh
    docker compose up -d --build
    ```

4. Make your web server pass requests for the domain to `http://127.0.0.1:8101`. It must
   pass the `Host` and `Authorization` headers as they are.

With Caddy in front, this is enough. Caddy passes both headers:

```text
demo.example.com {
	reverse_proxy 127.0.0.1:8101
}
```

With nginx, set the `Host` header. nginx passes `Authorization` by default:

```nginx
location / {
    proxy_pass http://127.0.0.1:8101;
    proxy_set_header Host $host;
    client_max_body_size 20m;
}
```

## What visitors can do

All visitors share the five graphs. They can change and delete everything in them, and
see each other's changes as they happen.

| Visitors can | What protects the demo |
|---|---|
| Change the same element as another visitor | The graphs have transactions. One of the two is told to try again, or asked before an overwrite. |
| Use the console | It runs Gremlin traversals only (`GRAPH_TRAVERSER_CONSOLE: traversals`). With Groovy, anyone with the password could run programs on the server. |
| Run a heavy query | A query stops after 15 seconds, in the viewer and in the database. All graphs share one database, so a heavy query slows the others down. |
| Run a query that needs too much memory | The database restarts, with the original data. |
| Import a file | Caddy accepts requests of up to 20 MB. |
| Break or empty a graph | Every `DEMO_RESET_HOURS`, counted from the last start, the database restarts with the original data. The graphs are gone for about 15 seconds then. |

The database also has no way to the internet, a read-only disk, and limits on memory,
processor and processes. The viewers have no way to the internet either. The viewers
and Caddy also run with a read-only disk and a memory limit.

## Manage the demo

| To | Run, in `demo/` |
|---|---|
| Bring the original data back now | `docker compose restart gremlin-server` |
| Read the logs | `docker compose logs -f` |
| Update | Copy the repository again, as in step 1, then `docker compose up -d --build` |
| Keep the old images when you update | Set `DEMO_VERSION` in `.env` to a new name before you build. |
| Go back to images that are still there | Set `DEMO_VERSION` to their name, then `docker compose up -d --no-build` |
| Change the password | Edit `.env`, then `docker compose up -d` |
| Stop, and remove all but the images | `docker compose down -v` |

`docker compose down -v` also removes Caddy's certificates. Caddy gets new ones at the
next start.

## The license of the database image

The image of the database is built on TinkerPop's Gremlin Server image. That image also
holds programs under the GPL, from Alpine and the JDK. You can run it. If you give the
image to someone, the terms of the GPL come with it.

## Check the result

1. Ask for the page without the password:

    ```sh
    curl -sI https://demo.example.com/
    ```

    The answer is `HTTP/2 401`.

2. Ask a viewer for its connection, with the password:

    ```sh
    curl -s -u 'demo:your-password' https://demo.example.com/northwind/api/info
    ```

    The answer contains `"connected":true` and `"console":"traversals"`.

3. Open `https://demo.example.com/` in a browser. The page links to the five graphs:
   `/air-routes/`, `/air-routes-small/`, `/northwind/`, `/grateful-dead/` and
   `/modern/`.

## If something goes wrong

| Problem | Cause | Fix |
|---|---|---|
| `docker compose` stops with `Copy .env.example to .env and fill it in` | `DEMO_PASSWORD` is not set. | Set it in `.env`. |
| Caddy's log says `Set DEMO_SITE in .env` | `DEMO_SITE` is empty. | Set it in `.env`, then run `docker compose up -d`. |
| `docker compose` stops with `Set DEMO_PORT in .env` | `behind-proxy.yml` is in `COMPOSE_FILE`, but `DEMO_PORT` is not set. | Set `DEMO_PORT` in `.env`. |
| `docker compose` does not know `!override` | Docker Compose is too old for `behind-proxy.yml`. | Update Docker Compose. |
| The browser shows a certificate error | Caddy has no certificate yet. The name does not point to the server, or port 80 is closed. | Check the DNS record and the firewall. Read `docker compose logs caddy`. |
| Behind another web server, the browser asks for the password again and again | The web server in front does not pass `Authorization`. | Pass the header as it is. |
| A graph is empty for a moment | The database restarted, by `DEMO_RESET_HOURS` or after a query that needed too much memory. | Wait about 15 seconds. |

## Related

- [Run it with Docker](docker.md)
- [Share it on your network](share-lan.md)
- [Example datasets](../reference/datasets.md): the five graphs.
- [Security without a login](../explanation/security.md)
- [Limits and timings](../reference/limits.md)
