---
description: Use a Policy with your own login to decide, per request, who may edit, import, generate test data and use the console in the embedded viewer.
---

# Give each user their own permissions

Use this guide when the viewer runs inside your Go program, behind your login, and
not every user may do everything. A `Policy` asks your login who made each request, and
says which actions that user may take. The page then shows each user only the controls
they may use.

## Before you start

- The viewer is mounted in your Go program. See
  [Put the viewer inside your Go service](../tutorials/embed-in-go.md).
- Your login middleware knows the user of each request, such as a session with groups
  or roles.

## What a policy can decide

A `Policy` decides four actions:

| Action | Allows |
|---|---|
| `viewer.Edit` | create, change and delete vertices, edges and properties |
| `viewer.Import` | add the elements of a GraphSON file |
| `viewer.Generate` | add made-up test data |
| `viewer.UseConsole` | run what `Options.Console` allows |

Three rules hold for every policy:

- **Reading is all or nothing.** Reading is not an action. Whoever reaches the viewer
  can read the whole graph: every label, element and property. A policy cannot hide
  part of it. If some users must not see some data, do not let them reach the viewer.
- **Each action other than `Edit` needs `Edit` as well.** A user who may import, but not
  edit, may do neither.
- **A policy can only take away.** `Options.ReadOnly` and `Options.Console` are the
  ceiling. With `ReadOnly: true`, nobody may take any action. With `ConsoleOff`, nobody
  may use the console.

`Options.Console` is the most that `UseConsole` can allow:

| `Options.Console` | The console runs |
|---|---|
| `viewer.ConsoleOff`, the default | nothing |
| `viewer.ConsoleTraversals` | Gremlin traversals, and no other code |
| `viewer.ConsoleScripts` | any Groovy script, so any code on the Gremlin Server |

!!! danger
    Do not give `ConsoleScripts` to users who may not run programs on the Gremlin
    Server. A script there can read files, open connections and start processes.

## Add the policy

1. Make your login middleware put the user into the request's context:

    ```go
    type userKey struct{}

    // WithUser returns ctx with u in it. Your login middleware calls it.
    func WithUser(ctx context.Context, u User) context.Context {
    	return context.WithValue(ctx, userKey{}, u)
    }

    // UserFrom returns the user that the login middleware put in ctx.
    func UserFrom(ctx context.Context) (User, bool) {
    	u, ok := ctx.Value(userKey{}).(User)
    	return u, ok
    }
    ```

    If your login library has its own function for this, use that instead.

2. Write the policy as a function. It gets the request, with your user in its context:

    ```go
    // inGroup says whether the user of r is in group.
    func inGroup(r *http.Request, group string) bool {
    	u, ok := UserFrom(r.Context())
    	return ok && slices.Contains(u.Groups, group)
    }

    // allow: everyone who is logged in may read, graph-editors may edit, and
    // graph-admins may also import, generate test data and use the console.
    func allow(r *http.Request, a viewer.Action) bool {
    	switch a {
    	case viewer.Edit:
    		return inGroup(r, "graph-editors") || inGroup(r, "graph-admins")
    	default: // viewer.Import, viewer.Generate, viewer.UseConsole
    		return inGroup(r, "graph-admins")
    	}
    }
    ```

3. Give the policy and the console's ceiling to `viewer.New`:

    ```go
    v, err := viewer.New(viewer.Options{
    	URL:     "ws://localhost:8182/gremlin",
    	Console: viewer.ConsoleTraversals, // the most that UseConsole can allow
    	Policy:  viewer.PolicyFunc(allow),
    })
    ```

4. Mount the viewer behind the login middleware, so that the policy sees the user:

    ```go
    mux.Handle("/tools/graph/", http.StripPrefix("/tools/graph", requireLogin(v)))
    ```

The policy runs for each request that takes an action, and for each request for
`/api/info`. Keep it fast: read the user from the context, and do not call a remote
service each time.

??? example "The whole program, with a stand-in for the login"

    ```go
    package main

    import (
    	"context"
    	"log"
    	"net/http"
    	"slices"

    	"github.com/aerickson1337/graph-traverser/viewer"
    )

    // User is who your login says made the request.
    type User struct {
    	Name   string
    	Groups []string
    }

    type userKey struct{}

    // WithUser returns ctx with u in it. Your login middleware calls it.
    func WithUser(ctx context.Context, u User) context.Context {
    	return context.WithValue(ctx, userKey{}, u)
    }

    // UserFrom returns the user that the login middleware put in ctx.
    func UserFrom(ctx context.Context) (User, bool) {
    	u, ok := ctx.Value(userKey{}).(User)
    	return u, ok
    }

    // inGroup says whether the user of r is in group.
    func inGroup(r *http.Request, group string) bool {
    	u, ok := UserFrom(r.Context())
    	return ok && slices.Contains(u.Groups, group)
    }

    // allow: everyone who is logged in may read, graph-editors may edit, and
    // graph-admins may also import, generate test data and use the console.
    func allow(r *http.Request, a viewer.Action) bool {
    	switch a {
    	case viewer.Edit:
    		return inGroup(r, "graph-editors") || inGroup(r, "graph-admins")
    	default: // viewer.Import, viewer.Generate, viewer.UseConsole
    		return inGroup(r, "graph-admins")
    	}
    }

    // sessions stands in for your session store.
    var sessions = map[string]User{
    	"s-ada":  {Name: "ada", Groups: []string{"graph-admins"}},
    	"s-eve":  {Name: "eve", Groups: []string{"graph-editors"}},
    	"s-rita": {Name: "rita"},
    }

    // requireLogin stands in for your login middleware: it finds the user of the
    // session cookie, and puts it in the request's context.
    func requireLogin(next http.Handler) http.Handler {
    	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
    		c, err := r.Cookie("session")
    		if err != nil {
    			http.Error(w, "log in first", http.StatusUnauthorized)
    			return
    		}
    		u, ok := sessions[c.Value]
    		if !ok {
    			http.Error(w, "log in first", http.StatusUnauthorized)
    			return
    		}
    		next.ServeHTTP(w, r.WithContext(WithUser(r.Context(), u)))
    	})
    }

    func main() {
    	v, err := viewer.New(viewer.Options{
    		URL:     "ws://localhost:8182/gremlin",
    		Console: viewer.ConsoleTraversals, // the most that UseConsole can allow
    		Policy:  viewer.PolicyFunc(allow),
    	})
    	if err != nil {
    		log.Fatal(err)
    	}
    	defer v.Close()

    	mux := http.NewServeMux()
    	mux.Handle("/tools/graph/", http.StripPrefix("/tools/graph", requireLogin(v)))
    	log.Fatal(http.ListenAndServe("127.0.0.1:8080", mux))
    }
    ```

## Common policies

Each of these is a function for `viewer.PolicyFunc`, with `inGroup` from above.

**One group may do everything, all others only read.** Since every action needs `Edit`,
one check is enough:

```go
// onlyEditors: one group may do everything, and all others only read.
func onlyEditors(r *http.Request, _ viewer.Action) bool {
	return inGroup(r, "graph-editors")
}
```

**Editors edit, admins also import, generate and use the console.** That is `allow`
above.

**Everyone edits, only admins add data in bulk or use the console:**

```go
// noBulk: everyone may edit, and only graph-admins may import, generate and use the console.
func noBulk(r *http.Request, a viewer.Action) bool {
	return a == viewer.Edit || inGroup(r, "graph-admins")
}
```

**Nobody changes anything.** Set `ReadOnly: true` in `viewer.Options`. You need no
policy for that.

## What each user sees

The page asks `/api/info` what its user may do, and draws only those controls. A user
who may not edit has no **New vertex**, no **Delete**, and cannot change a property. A
user without `Import` has no **Import**, and a user without `UseConsole` has no
**Console**.

A user who may not edit also has no **Export**, and a request for the file gets `403`. To
give it to everyone, set `Show: []viewer.Part{viewer.PartExport}`. Nobody sees the address
of the database, unless you show `viewer.PartAddress`. See
[Parts of the page](../reference/go-viewer.md#parts).

The page asks when it opens, and again after a lost connection. So a change to a user's
groups shows on the page after a reload. The viewer checks each request on the server
at once, so a button that is still on the page is not a way around the policy.

## The login and DNS rebinding

Embedded, the viewer accepts any host name, so that it works under your domains. The
program `graph-traverser` refuses unknown names instead. That check stops DNS
rebinding: a web page that points a name of its own at your server, and reads the graph
through a visitor's browser.

Your login is what stops such a page here. The page has none of your cookies or
headers, so the login refuses it. If you mount the viewer without a login, check
`r.Host` yourself, as [Connect to Amazon Neptune](neptune.md) shows.
[Security without a login](../explanation/security.md) explains this in full.

## Check the result

Do these steps for one user of each group. The examples use the stand-in login of the
whole program above, with a cookie `session`.

1. Ask the viewer what the user may do:

    ```sh
    curl -s -b session=s-rita http://127.0.0.1:8080/tools/graph/api/info
    ```

    For a reader, the answer contains `"readOnly":true`, `"console":"off"`,
    `"import":false` and `"generate":false`. For an admin, it contains
    `"readOnly":false`, `"console":"traversals"`, `"import":true` and
    `"generate":true`.

2. As a reader, try to create a vertex:

    ```sh
    curl -s -b session=s-rita -X POST http://127.0.0.1:8080/tools/graph/api/vertex \
      -d '{"label":"test","props":[]}'
    ```

    The answer is `{"error":"you may not change the graph here"}`, with status `403`.

3. Ask without a login:

    ```sh
    curl -s http://127.0.0.1:8080/tools/graph/api/info
    ```

    Your login refuses the request. The stand-in answers `log in first`, with status
    `401`.

Do not try step 2 as an editor: it creates the vertex.

## If something goes wrong

| Problem | Cause | Fix |
|---|---|---|
| Every user is a reader | The user is not in the context when the policy runs. | Mount the viewer inside the login middleware, as in step 4, and read the context key that the middleware sets. |
| Every user may do everything | `Options.Policy` is not set. | Set it with `viewer.PolicyFunc`. |
| A user may import, but has no **Import** | The policy does not allow `Edit` to that user. | Allow `Edit` too. Every action needs it. |
| Nobody has a **Console** | `Options.Console` is `ConsoleOff`, the default. | Set `ConsoleTraversals`. |
| Nobody may change anything | `Options.ReadOnly` is `true`. | Set it to `false`, and let the policy decide. |
| A user still has buttons after a change to their groups | The page asked `/api/info` before the change. | Reload the page. The server refuses the actions already. |
| Some users must not see some vertices | Reading is all or nothing. | Keep those users out of the viewer, or give them a viewer of a graph that holds only what they may see. |

## Related

- [Put the viewer inside your Go service](../tutorials/embed-in-go.md)
- [Go package viewer](../reference/go-viewer.md)
- [Shut the viewer down cleanly](embed-shutdown.md)
- [Count the viewer's errors](embed-errors.md)
- [Show it inside another page](frame.md)
- [Security without a login](../explanation/security.md)
