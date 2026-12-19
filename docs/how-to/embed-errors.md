---
description: Learn where the embedded viewer's errors go, count them by status code with a small middleware, and choose which ones to alert on.
---

# Count the viewer's errors

Use this guide when your Go program serves the viewer, and you want its errors in your
metrics and alerts. Almost no error of the viewer reaches your code. They go to the
browser instead, as an HTTP status. So you count the status codes.

## Before you start

- The viewer is mounted in your Go program. See
  [Put the viewer inside your Go service](../tutorials/embed-in-go.md).

## Where the errors go

| Error | Where it goes |
|---|---|
| A mistake in `viewer.Options`, such as an empty `URL`, a negative `Limit` or a bad `Caption` | `viewer.New` returns it. There are no sentinel errors to compare with. |
| Requests that `Shutdown` had to cancel | `v.Shutdown` returns `ctx.Err()`. See [Shut the viewer down cleanly](embed-shutdown.md). |
| A Gremlin server that cannot be reached | The browser gets `503`. `Options.Logger` also gets `gremlin server unreachable`, at Warn. |
| Everything else | The browser gets a status and `{"error":"…"}` as JSON. The page shows the message. |

`Options.Logger` is `slog.Default()` if you give none.

## Count the status codes

1. Check the error of `viewer.New` when the program starts:

    ```go
    v, err := viewer.New(viewer.Options{URL: "ws://localhost:8182/gremlin", Logger: logger})
    if err != nil {
    	log.Fatal(err) // a mistake in Options: the only error New returns
    }
    ```

2. Write a response writer that records the status code. Give it an `Unwrap` method:

    ```go
    // statusRecorder remembers the status code of an answer.
    type statusRecorder struct {
    	http.ResponseWriter
    	status int
    }

    func (s *statusRecorder) WriteHeader(code int) {
    	if s.status == 0 {
    		s.status = code
    	}
    	s.ResponseWriter.WriteHeader(code)
    }

    func (s *statusRecorder) Write(b []byte) (int, error) {
    	if s.status == 0 {
    		s.status = http.StatusOK
    	}
    	return s.ResponseWriter.Write(b)
    }

    // Unwrap lets http.ResponseController reach the writer below. The viewer uses it
    // to end the requests it is still answering when Shutdown runs out of time.
    func (s *statusRecorder) Unwrap() http.ResponseWriter { return s.ResponseWriter }
    ```

3. Write a middleware that counts each answer by its status code. Here it counts into
   an `expvar` map. Use your own metrics library instead, if you have one:

    ```go
    // statuses counts the viewer's answers by status code.
    var statuses = expvar.NewMap("graph_viewer_responses")

    // countStatus counts the status code of every answer of next.
    func countStatus(next http.Handler) http.Handler {
    	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
    		rec := &statusRecorder{ResponseWriter: w}
    		next.ServeHTTP(rec, r)
    		if rec.status == 0 {
    			rec.status = http.StatusOK // nothing written: net/http sends 200
    		}
    		statuses.Add(strconv.Itoa(rec.status), 1)
    	})
    }
    ```

4. Wrap the viewer in the middleware:

    ```go
    mux.Handle("/tools/graph/", http.StripPrefix("/tools/graph", countStatus(v)))
    ```

Without `Unwrap`, the viewer cannot reach the connection through your wrapper. When
`Shutdown` runs out of time, a request that reads a large upload then continues until the
client stops.

??? example "The whole program"

    ```go
    package main

    import (
    	"expvar"
    	"log"
    	"log/slog"
    	"net/http"
    	"strconv"

    	"github.com/aerickson1337/graph-traverser/viewer"
    )

    // statuses counts the viewer's answers by status code. expvar serves it at /debug/vars.
    var statuses = expvar.NewMap("graph_viewer_responses")

    // statusRecorder remembers the status code of an answer.
    type statusRecorder struct {
    	http.ResponseWriter
    	status int
    }

    func (s *statusRecorder) WriteHeader(code int) {
    	if s.status == 0 {
    		s.status = code
    	}
    	s.ResponseWriter.WriteHeader(code)
    }

    func (s *statusRecorder) Write(b []byte) (int, error) {
    	if s.status == 0 {
    		s.status = http.StatusOK
    	}
    	return s.ResponseWriter.Write(b)
    }

    // Unwrap lets http.ResponseController reach the writer below. The viewer uses it
    // to end the requests it is still answering when Shutdown runs out of time.
    func (s *statusRecorder) Unwrap() http.ResponseWriter { return s.ResponseWriter }

    // countStatus counts the status code of every answer of next.
    func countStatus(next http.Handler) http.Handler {
    	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
    		rec := &statusRecorder{ResponseWriter: w}
    		next.ServeHTTP(rec, r)
    		if rec.status == 0 {
    			rec.status = http.StatusOK // nothing written: net/http sends 200
    		}
    		statuses.Add(strconv.Itoa(rec.status), 1)
    	})
    }

    func main() {
    	v, err := viewer.New(viewer.Options{
    		URL:    "ws://localhost:8182/gremlin",
    		Logger: slog.Default(), // gets a Warn when the database cannot be reached
    	})
    	if err != nil {
    		log.Fatal(err) // a mistake in Options: the only error New returns
    	}
    	defer v.Close()

    	mux := http.NewServeMux()
    	mux.Handle("/tools/graph/", http.StripPrefix("/tools/graph", countStatus(v))) // put your login in front
    	mux.Handle("GET /debug/vars", expvar.Handler())
    	log.Fatal(http.ListenAndServe("127.0.0.1:8080", mux))
    }
    ```

    Keep `/debug/vars` on an address that only your monitoring can reach.

## What each status means

| Status | When |
|---|---|
| `200` | The answer. |
| `304` | Nothing changed. Each open page holds a request for a change for up to 30 seconds, and gets `304` if none came. Files that the browser has already also get `304`. |
| `400` | A request that the viewer cannot read, such as a file to import that is not GraphSON, or a body that is too large. |
| `403` | Not allowed: `ReadOnly`, the `Policy`, or the console off. Also a write from a page of another site, with a plain-text body. |
| `404` | The element is gone. Also a path that the viewer does not have, with a plain-text body. |
| `405` | A method that the path does not take. The page never sends one. |
| `409` | Someone else changed the same property first. The page offers to overwrite it. |
| `422` | The Gremlin server refused the query, or did not answer in time. |
| `500` | An answer that could not be encoded. That is a bug. |
| `503` | The Gremlin server cannot be reached, or the viewer shuts down. |

## Choose what to alert on

| Signal | Means | Alert |
|---|---|---|
| Any `500` | A bug in graph-traverser. | Yes. Report it, with the request. |
| `503` for more than a few minutes | The Gremlin server is down, or out of reach. | Yes. A short burst during a deploy comes from the old program, which shuts down. |
| More `422` than usual | Slow queries that time out, or queries that the server refuses. | Watch it. Some `422` come from users' own console queries. |
| `400`, `403`, `404`, `409` | What users did, or tried. | No. |
| Many `304` | Open pages. Their number follows the number of open pages. | No. |

Exclude `GET /api/graph` from latency alerts. Its long requests are the held requests of
open pages, and are not slow answers.

To watch the database itself, read `connected` from `/api/info`, such as
`/tools/graph/api/info`. It is `false` when the viewer cannot reach the Gremlin server,
and `error` says why. The path `/healthz` says only that the viewer answers.

## Check the result

1. Start the program, with the Gremlin server stopped.
2. Open <http://127.0.0.1:8080/tools/graph/>.
3. Read the counts:

    ```sh
    curl -s http://127.0.0.1:8080/debug/vars | grep graph_viewer_responses
    ```

    The counts contain `"503"`. The program's log has a line
    `WARN gremlin server unreachable`.

4. Start the Gremlin server.
5. Read the counts again. The counts of `200` and `304` increase, and the count of `503`
   stays the same.

## If something goes wrong

| Problem | Cause | Fix |
|---|---|---|
| Every answer counts as `200` | The wrapper does not see `WriteHeader`, or it records the status after `Write`. | Wrap the viewer itself, and record the first status only. |
| No count of `401` | The login answers before the middleware that counts. | Put that middleware outside the login, if you want those too. |
| No `WARN` line in your logs | `Options.Logger` writes elsewhere, or drops Warn. | Give the logger that your program uses. |
| `v.Shutdown` waits past its deadline for a slow upload | The wrapper has no `Unwrap` method. | Add `Unwrap`, as in step 2. |
| The `304` count grows fast | That is the held requests of open pages. | Nothing. Exclude `304` from error rates. |

## Related

- [Put the viewer inside your Go service](../tutorials/embed-in-go.md)
- [Go package viewer](../reference/go-viewer.md)
- [HTTP API](../reference/http-api.md)
- [Shut the viewer down cleanly](embed-shutdown.md)
- [Limits and timings](../reference/limits.md)
