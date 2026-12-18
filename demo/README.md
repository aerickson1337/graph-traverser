# A demo to share

Five example graphs behind one login, for a server on the internet. It needs Docker
with Compose and about 2 GB of memory.

## Deploy

1. Point a domain name at the server, and let ports 80 and 443 through its firewall.
2. Copy the repository over. Without a place to clone from, this sends the last commit:

   ```sh
   git archive HEAD | ssh you@server 'mkdir -p graph-traverser && tar x -C graph-traverser'
   ```
3. On the server:

   ```sh
   cd graph-traverser/demo
   cp .env.example .env      # fill in DEMO_SITE and DEMO_PASSWORD
   docker compose up -d --build
   ```

Then open `https://` and your domain. Caddy gets the certificate by itself. The datasets
are downloaded while building and are part of the image, with their licenses in
`/datasets/licenses`. The image of the database is built on TinkerPop's, which also
holds programs under the GPL (from Alpine and the JDK): fine to run, but if you give
the image to someone, the GPL's terms come with it.

| | |
|---|---|
| Bring the original data back now | `docker compose restart gremlin-server` |
| See what is going on | `docker compose logs -f` |
| Update | Copy the repository again, then `docker compose up -d --build` |
| Change the password | Edit `.env`, then `docker compose up -d` |
| Stop, and remove everything but the images | `docker compose down -v` |

## Behind another web server

If one already has ports 80 and 443, set `COMPOSE_FILE` and `DEMO_PORT` in `.env` as
`.env.example` shows. The demo is then plain http on 127.0.0.1 at that port, and nothing
else is published. The web server in front takes care of the domain and https, and has to
pass on the `Host` and `Authorization` headers. The password stays here.

## What visitors can do

They share the graphs, so they can change and delete everything in them, and see each
other do it. A restart undoes it, and happens by itself every `DEMO_RESET_HOURS`,
counted from the last start. The data is gone for about 15 seconds then.

- **Two people change the same thing at once:** one of them is told to try again, or asked
  before they overwrite a property. The graphs have transactions, so they stay intact.
- **The console** runs traversals only. With Groovy, as the viewer has it by default,
  anyone with the password could run programs on the server.
- **The database** has no way to the internet, a read-only disk, and limits on memory
  and processor. A query stops after 15 seconds. One that needs too much memory restarts
  the database, with the original data.
- **A heavy query slows others down**, since all graphs share one database.

The password keeps strangers and bots out, not the people you give it to. Never put
anything private in these graphs.
