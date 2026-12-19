---
description: Stop a Go program that embeds the viewer without waiting for the requests that open pages hold, and without cutting off an import.
---

# Shut the viewer down cleanly

Use this guide when your Go program serves the viewer and must stop quickly, such as on
a deploy or ++ctrl+c++. Each open page holds a request to the viewer, which waits for
the graph to change, for up to 30 seconds. Your server's `Shutdown` waits for those
requests. The viewer's own `Shutdown` answers them at once.

## Before you start

- The viewer is mounted in your Go program. See
  [Put the viewer inside your Go service](../tutorials/embed-in-go.md).
- Your program uses an `http.Server`, so that it can call `srv.Shutdown`.

## Stop the viewer, then the server

1. Create the viewer, and close it when the function returns:

    ```go
    v, err := viewer.New(viewer.Options{URL: url})
    if err != nil {
    	return err
    }
    defer v.Close() // if something fails before Shutdown
    ```

2. Make a context that ends on `SIGINT` or `SIGTERM`:

    ```go
    ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
    defer stop()
    ```

3. When that context ends, make one deadline for both shutdowns:

    ```go
    shut, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
    defer cancel()
    ```

4. Call the viewer's `Shutdown` first, with that deadline:

    ```go
    _ = v.Shutdown(shut)
    ```

5. Call the server's `Shutdown` next, with the same deadline:

    ```go
    _ = srv.Shutdown(shut)
    ```

6. Wait for both to finish before `main` returns. `ListenAndServe` returns as soon as
   `srv.Shutdown` starts.

Here is the whole program:

```go
package main

import (
	"context"
	"errors"
	"flag"
	"log"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/aerickson1337/graph-traverser/viewer"
)

func main() {
	url := flag.String("url", "ws://localhost:8182/gremlin", "the Gremlin endpoint")
	flag.Parse()
	if err := run(*url); err != nil {
		log.Fatal(err)
	}
}

func run(url string) error {
	v, err := viewer.New(viewer.Options{URL: url})
	if err != nil {
		return err
	}
	defer v.Close() // if something fails before Shutdown

	mux := http.NewServeMux()
	mux.Handle("/tools/graph/", http.StripPrefix("/tools/graph", v)) // put your login in front
	srv := &http.Server{Addr: "127.0.0.1:8080", Handler: mux, ReadHeaderTimeout: 10 * time.Second}

	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	stopped := make(chan struct{})
	go func() {
		defer close(stopped)
		<-ctx.Done()
		shut, cancel := context.WithTimeout(context.WithoutCancel(ctx), 10*time.Second)
		defer cancel()
		if err := v.Shutdown(shut); err != nil { // first: it answers the requests it holds
			log.Printf("viewer: %v", err)
		}
		if err := srv.Shutdown(shut); err != nil {
			log.Printf("server: %v", err)
		}
	}()

	log.Print("open http://127.0.0.1:8080/tools/graph/")
	if err := srv.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		return err
	}
	<-stopped // ListenAndServe returns as soon as Shutdown starts
	return nil
}
```

The program `examples/embed` in the repository stops the same way, behind a login.

## What Shutdown does

`v.Shutdown(ctx)`:

1. answers each new request with `503` and `{"error":"the graph viewer has shut down"}`,
2. answers at once the requests that wait for a change in the graph,
3. waits for the requests that it has not answered yet, such as a large import,
4. cancels those requests if `ctx` ends first, waits for them to end, and returns
   `ctx.Err()`,
5. closes the connection to the database, in either case, before it returns.

So when `Shutdown` returns, nothing of the viewer runs any more. It returns `nil` if all
requests ended in time. A request that it canceled may have left its work unfinished.
The error `context.DeadlineExceeded` tells you so.

```go
if err := v.Shutdown(shut); errors.Is(err, context.DeadlineExceeded) {
	log.Print("graph viewer: some requests were cut off")
}
```

`v.Close()` does the same at once: it cancels the requests that it has not
answered yet, and does not wait for them. It always returns `nil`. A second call of
`Shutdown` or `Close` waits for the first call to finish.

!!! warning
    Do not call `Shutdown` or `Close` from a request that the viewer serves. The call
    would wait for that request, which is itself. Call it from `main`, or from a
    goroutine of its own.

## Check the result

1. Start the program.
2. Open <http://127.0.0.1:8080/tools/graph/> in a browser.
3. Press ++ctrl+c++ in the program's terminal.

The program stops within a second, although the page is open. The page shows a banner,
and tries again every few seconds.

To see the held request yourself, without a browser:

1. Get the version tag of the graph:

    ```sh
    etag=$(curl -sI http://127.0.0.1:8080/tools/graph/api/graph | grep -i '^etag' | cut -d' ' -f2 | tr -d '\r')
    ```

2. Send a request that waits for a change, up to 30 seconds:

    ```sh
    time curl -s -o /dev/null -w '%{http_code}\n' -H "If-None-Match: $etag" \
      'http://127.0.0.1:8080/tools/graph/api/graph?wait=30'
    ```

3. Press ++ctrl+c++ in the program's terminal, while `curl` waits.

`curl` prints `304` at once, and the program stops. Without `v.Shutdown`, both wait
until the deadline of 10 seconds, and the program logs
`server: context deadline exceeded`.

## If something goes wrong

| Problem | Cause | Fix |
|---|---|---|
| The program takes 10 seconds to stop, and logs `context deadline exceeded` | `srv.Shutdown` waits for the requests that the viewer holds. | Call `v.Shutdown` before `srv.Shutdown`. |
| The program stops before `Shutdown` has finished | `main` returns when `ListenAndServe` returns. | Wait for the shutdown goroutine, as with `stopped` above. |
| `v.Shutdown` returns `context deadline exceeded` | A request, such as a large import, took longer than the deadline. | Give a longer deadline, if your platform allows it. |
| The program does not stop at all | `Shutdown` was called from a request to the viewer. | Call it from outside the viewer's requests. |
| `v.Shutdown` waits past its deadline for a slow upload | A middleware's response writer has no `Unwrap` method, so the viewer cannot end the read of the request's body. | Give the wrapper an `Unwrap` method. See [Count the viewer's errors](embed-errors.md). |
| Browsers see `503` during a deploy | The viewer refuses new requests once `Shutdown` starts. | Nothing: the page tries again, and finds the new program. |

## Related

- [Put the viewer inside your Go service](../tutorials/embed-in-go.md)
- [Go package viewer](../reference/go-viewer.md)
- [Count the viewer's errors](embed-errors.md)
- [Limits and timings](../reference/limits.md)
