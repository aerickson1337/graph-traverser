---
description: Build a small Go service that serves graph-traverser under its own path, behind a login, with what each role may do, and shuts down cleanly.
---

# Put the viewer inside your Go service

<span class="gt-level gt-level--3" title="Level: for Go developers"><i></i><i></i><i></i></span> About 30 minutes

graph-traverser is also a Go package, [`viewer`](../reference/go-viewer.md). It is the
whole viewer, UI included, as an `http.Handler`. In this tutorial we build a small admin
service around it, step by step:

1. serve the viewer under `/tools/graph/`,
2. put it behind a login,
3. give readers, editors and admins different rights,
4. and shut it down without keeping anyone waiting.

At the end you have a program of about a hundred lines, which you can copy into your own
service.

<figure class="gt-shot gt-shot--half" markdown="span">
  ![Two right panes side by side for the same customer. A reader sees only Focus, Hide, Copy as JSON and Copy link, and no remove buttons on the properties. An editor also sees Connect, Duplicate and Delete, and can change each property.](../assets/shots/embed-roles-light.webp#only-light){ loading=lazy }
  ![Two right panes side by side for the same customer. A reader sees only Focus, Hide, Copy as JSON and Copy link, and no remove buttons on the properties. An editor also sees Connect, Duplicate and Delete, and can change each property.](../assets/shots/embed-roles-dark.webp#only-dark){ loading=lazy }
  <figcaption>The same vertex for a reader (left) and an editor (right). The viewer shows each user only what they may do.</figcaption>
</figure>

## Before you start

You need:

- Go 1.26 or newer.
- Docker, for the Gremlin Server.
- The shop's data from the previous tutorial: [shop.json](../assets/files/shop.json).

## 1. Start a Gremlin Server

```sh
docker run -d --name admin-db -p 127.0.0.1:8182:8182 tinkerpop/gremlin-server:3.7.4
```

It starts with an empty graph. We fill it from the viewer in step 3.

## 2. Create the program

Make a new module and add graph-traverser to it:

```sh
mkdir graph-admin && cd graph-admin
go mod init example.com/graph-admin
go get github.com/aerickson1337/graph-traverser@latest
```

Create `main.go` with this content:

```go
package main

import (
	"log"
	"net/http"

	"github.com/aerickson1337/graph-traverser/viewer"
)

func main() {
	v, err := viewer.New(viewer.Options{
		URL:     "ws://localhost:8182/gremlin",
		Caption: "name",
	})
	if err != nil {
		log.Fatal(err)
	}
	defer v.Close()

	mux := http.NewServeMux()
	mux.Handle("/tools/graph/", http.StripPrefix("/tools/graph", v))

	log.Print("open http://127.0.0.1:8080/tools/graph/")
	log.Fatal(http.ListenAndServe("127.0.0.1:8080", mux))
}
```

Three lines do the work:

- `viewer.New` makes the viewer. Only `URL` is required. It does not connect yet: it
  connects on the first request, and again whenever the connection breaks. So your
  service can start before the database.
- `http.StripPrefix` mounts it under a path of your choice. The viewer's page uses only
  relative addresses, so any path works.
- `Caption: "name"` writes each vertex's `name` under it, as `-caption name` does for the
  program.

Run it:

```sh
go run .
```

Open <http://127.0.0.1:8080/tools/graph/>.

!!! success "Check"
    The viewer opens with **The graph is empty**. The top bar has **Import**, but no
    **Console**: in the package, the console is off unless you set `Console`.

## 3. Fill the graph

1. Click **Import**.
2. Choose `shop.json`, and click **Import**.

The shop's 62 vertices appear. Click a customer: the right pane has **Delete**, and every
property can be changed.

Right now, anyone who can reach port 8080 can do that. The viewer has no login of its
own. That is your service's job.

## 4. Put it behind a login

Your service has its own login, with sessions and roles. Here a cookie named `role`
stands in for it. Stop the program with ++ctrl+c++, and add these two functions at the
end of `main.go`:

```go
// role stands in for your own login: here, whatever the role cookie says.
func role(r *http.Request) string {
	c, err := r.Cookie("role")
	if err != nil {
		return ""
	}
	return c.Value
}

// loggedIn lets in only those who are logged in.
func loggedIn(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if role(r) == "" {
			http.Error(w, "log in first: /login?role=reader, editor or admin", http.StatusUnauthorized)
			return
		}
		next.ServeHTTP(w, r)
	})
}
```

And a handler that "logs in", by setting the cookie:

```go
// login sets the role cookie, as your own login would set a session.
func login(w http.ResponseWriter, r *http.Request) {
	http.SetCookie(w, &http.Cookie{Name: "role", Value: r.URL.Query().Get("role"), Path: "/", HttpOnly: true, SameSite: http.SameSiteLaxMode})
	http.Redirect(w, r, "/tools/graph/", http.StatusSeeOther)
}
```

In `main`, wrap the viewer in `loggedIn`, and add the login route:

```go
	mux.Handle("/tools/graph/", http.StripPrefix("/tools/graph", loggedIn(v)))
	mux.HandleFunc("GET /login", login)
```

Run it again, and open <http://127.0.0.1:8080/tools/graph/>.

!!! success "Check"
    The page says **log in first**. Open
    <http://127.0.0.1:8080/login?role=editor>: it sends you to the viewer, which works as
    before.

The login also protects against a trick called DNS rebinding. The program
`graph-traverser` refuses host names it does not know, because a web page could point a
name of its own at your machine. The package accepts any host name instead, so that it
works behind your domains. The cookie is what stops such a page: it does not have it.
[Security without a login](../explanation/security.md) explains this in full.

## 5. Decide what each role may do

Every user who gets past `loggedIn` may now do everything. A `Policy` decides, for each
request, whether the user may take an action:

| Action | What it allows |
|---|---|
| `viewer.Edit` | create, change and delete vertices, edges and properties |
| `viewer.Import` | add the elements of a GraphSON file |
| `viewer.Generate` | add made-up test data |
| `viewer.UseConsole` | run what the console allows |

Reading is not an action. Whoever reaches the viewer can read the whole graph.

Add this function:

```go
// allow says what each role may do. Everyone who is logged in may read.
func allow(r *http.Request, a viewer.Action) bool {
	switch role(r) {
	case "admin":
		return true // edit, import, generate test data, and the console
	case "editor":
		return a == viewer.Edit
	default:
		return false // a reader
	}
}
```

And give it to the viewer. Turn the console on too, for traversals only:

```go
	v, err := viewer.New(viewer.Options{
		URL:     "ws://localhost:8182/gremlin",
		Caption: "name",
		Console: viewer.ConsoleTraversals,
		Policy:  viewer.PolicyFunc(allow),
	})
```

`ConsoleTraversals` runs Gremlin traversals and nothing else. `ConsoleScripts` would run
any Groovy code on the Gremlin Server, which is rarely what you want for a team.

Run the program, and try each role:

1. Open <http://127.0.0.1:8080/login?role=reader>, and click a customer.
2. Open <http://127.0.0.1:8080/login?role=editor>, and click the same customer.
3. Open <http://127.0.0.1:8080/login?role=admin>.

!!! success "Check"
    - The **reader** has no **Import**, no **Console**, no **New vertex**, and cannot
      change a property.
    - The **editor** can edit, but has no **Import** and no **Console**.
    - The **admin** has everything, and the **Console** runs traversals.

A `Policy` can only take away. It cannot allow what `ReadOnly` or `Console` forbid.
And each action other than `Edit` needs `Edit` too: a user who may import but not edit
gets neither. The page asks the viewer what this user may do, and draws only those
controls. The viewer checks each request again on the server, so a hidden button is not
the only guard.

## 6. Shut down cleanly

Every open page holds a request to the viewer, waiting for the graph to change, for up
to 25 seconds. If your service calls `srv.Shutdown` alone, it waits for those requests.
Call the viewer's `Shutdown` first: it answers them at once.

Replace the last two lines of `main` with these:

```go
	srv := &http.Server{Addr: "127.0.0.1:8080", Handler: mux, ReadHeaderTimeout: 10 * time.Second}
	stopped := make(chan struct{})
	go stopOnSignal(srv, v, stopped)
	log.Print("open http://127.0.0.1:8080/login?role=editor")
	if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		log.Print(err)
		return
	}
	<-stopped // ListenAndServe returns as soon as Shutdown starts: wait for it to end
```

`ListenAndServe` returns as soon as the shutdown starts, so `main` waits on `stopped`
until it ends. And add the function that stops both:

```go
// stopOnSignal shuts down on Ctrl+C: the viewer first, then the server. It closes
// stopped when both are done.
func stopOnSignal(srv *http.Server, v *viewer.Viewer, stopped chan<- struct{}) {
	defer close(stopped)
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	<-ctx.Done()
	shut, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	_ = v.Shutdown(shut) // answers the requests it holds open, which would keep srv waiting
	_ = srv.Shutdown(shut)
}
```

Add the new packages to the imports: `context`, `errors`, `os`, `os/signal`, `syscall`
and `time`.

Run the program, open the viewer, and press ++ctrl+c++ in the terminal.

!!! success "Check"
    The program stops at once, even with the viewer open in the browser. The page shows
    that the viewer is gone, and tries again every few seconds.

## The whole program

??? example "main.go"

    ```go
    --8<-- "docs/examples/graph-admin/main.go"
    ```

When you are done, stop the program, and remove the database:

```sh
docker rm -f admin-db
```

## What you learned

- `viewer.New` returns an `http.Handler`. Mount it under any path with
  `http.StripPrefix`.
- The viewer has no login. Put yours in front of it. The login is also what keeps
  DNS-rebinding pages out.
- A `Policy` takes away actions per request: `Edit`, `Import`, `Generate` and
  `UseConsole`. The page shows each user only what they may do.
- Call `Shutdown` on the viewer before your server's `Shutdown`, with the same deadline.

## Next

- [Go package viewer](../reference/go-viewer.md): every option, and the errors.
- [Give each user their own permissions](../how-to/embed-permissions.md): policies for
  real logins.
- [Count the viewer's errors](../how-to/embed-errors.md): the status codes, for your
  metrics.
- [Show it inside another page](../how-to/frame.md): put the viewer in a frame of your
  admin dashboard.
