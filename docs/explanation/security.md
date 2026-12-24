---
description: Why the standalone viewer has no login, what protects it instead, where those protections end, and what to do when you need more.
---

# Security without a login

The standalone viewer has no login. Whoever can open its page can read the whole graph,
change it, and, by default, run any script on the Gremlin Server. This page explains why
it is built that way, what keeps strangers out all the same, and when that is not
enough.

## No login, on purpose

graph-traverser is a development tool. Its first home is your own machine, next to a
development database, where the only user is you. A login there would be one more
password, and would protect nothing.

So the standalone program does not try to be a shared service. Instead, it makes sure
that "whoever can open the page" means *you*, unless you decide otherwise. When you
need accounts, there are two ways: put the viewer behind a login of your own, or embed
it in a Go program that has one. Both are covered at the end of this page.

## Only your machine, by default

The program listens on `127.0.0.1:8183`. Only programs on the same machine can reach
that address. Another computer on your network cannot connect at all.

The Docker image listens on all addresses inside its container, since nothing could
reach it otherwise. The examples publish its port on `127.0.0.1` of the host, so the
result is the same. To open it to your network, you set `-listen`, or
`GRAPH_TRAVERSER_BIND` with Docker Compose, on purpose. See
[Share it on your network](../how-to/share-lan.md).

## Other websites, through your browser

Listening on `127.0.0.1` keeps other computers out. It does not keep out the web pages
you visit. Your browser runs on your machine, and it can reach `127.0.0.1` too. A
page on some other site could try to use your browser to talk to the viewer. There are
three ways it could try, and the viewer has an answer to each.

### Sending a change from another site

A page on `evil.example` can make your browser send a `POST` to
`http://localhost:8183/api/delete`. The browser would send it, and without a check, the
viewer would delete.

The viewer uses Go's cross-origin protection against this. Browsers mark each request
with where it comes from, in the `Sec-Fetch-Site` header, or, in older browsers, the
`Origin` header. The viewer refuses every request that changes something when those
headers say it comes from another site. Requests without either header pass. Current
browsers send at least one of them, so such a request comes from a program such as
`curl`, which a web page cannot drive.

The same page also cannot *read* the viewer's answers. The browser's same-origin rule
forbids that, and the viewer does not relax it.

### DNS rebinding

The same-origin rule has a gap, and this attack goes through it. In plain words:

1. You visit `evil.example`. Its page loads in your browser.
2. The owner of `evil.example` changes the name's address in DNS, to `127.0.0.1`.
3. The page asks for `http://evil.example:8183/api/graph`. The browser looks up the name
   again, gets `127.0.0.1`, and reaches the viewer on your machine.
4. To the browser, the page and the viewer now have the same origin, `evil.example`. So
   the page can read the answers, and send changes as if it were the viewer's own page.

One thing gives the attack away. The request says which name it was sent to, in its
`Host` header, and that name is `evil.example`.

So the standalone viewer refuses requests for names it does not know, with
**host "evil.example:8183" is not allowed**. It accepts:

- **IP addresses**, such as `127.0.0.1` or `192.168.1.20`. An IP address is not looked up
  in DNS, so it cannot be pointed elsewhere.
- **Names without a dot**, such as `localhost`, or a Docker Compose service name like
  `graph-traverser`. Nobody outside your machine or network can register such a name.
- **Names that end in `.localhost`**, which browsers keep on your own machine.
- **The names you list** with `-allow-host`, such as `graphs.example.lan`. A proxy in
  front of the viewer that checks names itself can use `-allow-host '*'`.

### Clickjacking

A page could also show the viewer inside an invisible frame, and lay its own buttons on
top. You think you click "Play", and you click **Delete**.

The viewer tells browsers not to show it in a frame at all, with the
`frame-ancestors 'none'` rule of its Content Security Policy. To show it inside your own
dashboard, list the pages that may frame it with `-frame-ancestors`. See
[Show it inside another page](../how-to/frame.md).

The same policy lets the page run scripts from the viewer itself, and from nowhere else.
This is a second line of defence, should text from the graph ever end up in the page as
code.

## The console

The console can do more than any other part of the viewer. What it can do depends on
`-console`:

- **`groovy`**, the default of the standalone program, sends your text to Gremlin Server
  as a script. Gremlin Server runs Groovy scripts as Java code. So whoever can use the
  console can do whatever the Gremlin Server's user can do on its machine: read its
  files, read its environment, and start programs.
- **`traversals`** hands your text to TinkerPop's own parser of the Gremlin language,
  with only `g` known to it. The text travels as a value, never as part of a script. The
  tests check that `1 + 1`, `'id'.execute().text`, `System.getenv()` and `g.getGraph()`
  are all refused, and that `'Ada ${1 + 1}'` is stored as that text.
- **`off`** removes the console.

`traversals` is not harmless. A traversal can do anything `g` can: `g.V().drop()`
empties the graph. And `g.io()` reads and writes files on the machine of the Gremlin
Server. Use it when you trust people with the graph, but not with the server.

Two more things to know:

- These settings guard the console of the viewer. Whoever can reach the Gremlin Server's
  own port can send it scripts without the viewer. Keep that port as closed as the
  viewer.
- The console counts as a change. A read-only viewer has no console, and an embedded
  viewer allows it only to users who may edit.

## Read-only

`-read-only` refuses every change, from every user, and turns the console off. It
does not limit reading: a read-only viewer still shows the whole graph to whoever can
open it. Use it to show a graph to people who should look, but not touch.

In the terminal, `graph-traverser query` reads only, unless you add `-write`. This is for
mistakes, such as those of a coding agent that tries something. It is no protection from
someone who means harm: whoever can run the command can add `-write`, or talk to the
database without it. For that, use a database user without the right to write.

## Passwords

If Gremlin Server asks for a password, give it in the environment variable
`GRAPH_TRAVERSER_PASSWORD`. There is no flag for it, on purpose: other users of the same
machine can see the flags of every running program, for example with `ps`.

The Gremlin URL appears in the log and at the top of the page. Both times, the viewer
removes any user name, password and query from it first.

## Embedded in your own Go program

The Go package `viewer` is the same viewer as an `http.Handler`. Some choices differ,
because it is meant to sit behind your login:

- **There is no host-name check.** A DNS-rebinding page has no cookie or header of your
  login, so your login keeps it out. Without a login, check `r.Host` yourself.
- **Cross-origin protection and the Content Security Policy stay on.**
- **The console is off** unless you choose `ConsoleTraversals` or `ConsoleScripts`.
- **A `Policy` decides per request** what each user may do: `Edit`, `Import`,
  `Generate` and `UseConsole`. It can only take away what the options allow. Every action
  other than `Edit` needs `Edit` as well. The page shows each user only the controls they
  may use.
- **Reading is all or nothing.** Whoever reaches the viewer can read the whole graph. A
  [view](../reference/views.md) changes what a page opens with, not what a person may read.
  There is no hiding some labels or properties from some users.

See [Give each user their own permissions](../how-to/embed-permissions.md).

## If you want this, do that

| If you want to | Do this |
|---|---|
| Use it on your own machine | Nothing. The defaults are made for this. |
| Show a graph, without changes | Start it with `-read-only`. That also sets the console to `off`. |
| Share it with people on your network | Listen on the network address, list dotted names with `-allow-host`, and consider `-console traversals`. Everyone who can reach it can change the graph. See [Share it on your network](../how-to/share-lan.md). |
| Share it with a team, with accounts | Put it behind a proxy that asks for a login, or embed it in a Go program with your login and a `Policy`. See [Give each user their own permissions](../how-to/embed-permissions.md). |
| Put a demo on the internet | A password in front, `-console traversals`, and a database that has nothing private, no way to the internet, a read-only disk and limits on memory. See [Put a demo on the internet](../how-to/public-demo.md). |
| Show it inside a dashboard | List the dashboard with `-frame-ancestors`, or `FrameAncestors` in Go. See [Show it inside another page](../how-to/frame.md). |
| Hide some data from some users | The viewer cannot. Give those users a viewer of another graph. |
| Keep the database password safe | Set `GRAPH_TRAVERSER_PASSWORD`, never a flag. |

## Related

- [Install graph-traverser](../how-to/install.md): the binary and the Docker image.
- [Share it on your network](../how-to/share-lan.md): listen beyond
  `127.0.0.1`, and allow host names.
- [Put a demo on the internet](../how-to/public-demo.md): a password, and a database
  that resets.
- [Show it inside another page](../how-to/frame.md): `-frame-ancestors`.
- [Give each user their own permissions](../how-to/embed-permissions.md): a `Policy` in
  your Go program.
- [Run Gremlin in the console](../how-to/console.md): what the console does.
- [Command line and environment](../reference/options.md): `-listen`, `-allow-host`, `-console`,
  `-read-only`.
- [Go package viewer](../reference/go-viewer.md): `Options`, `Policy` and `Action`.
