---
description: Browse an Amazon Neptune cluster with IAM authentication, with the example program examples/neptune, or sign the connections in your own Go program. Experimental.
---

# Connect to Amazon Neptune

!!! warning "Experimental"
    Nobody has run this against a real Neptune cluster yet. The tests check only the
    form of the signed headers. Start with `-read-only`, which is the default here, and
    report what you find.

Use this guide when your graph is in an Amazon Neptune cluster that uses IAM
authentication. The program `graph-traverser` cannot sign its connections for IAM. The
example program `examples/neptune` can: it serves the viewer, and signs each connection
with AWS Signature Version 4 (SigV4). It is a Go module of its own, so graph-traverser
itself does not depend on the AWS SDK.

## Before you start

- Go 1.26 or newer, and git.
- A machine that can reach the cluster's endpoint on its port, `8182` by default.
  A Neptune cluster is usually reachable only from inside its VPC. So that is often a
  machine in the same VPC, or one with a tunnel to it.
- AWS credentials that the usual chain of the AWS SDK finds: environment variables,
  a profile in `~/.aws`, or the role of the instance or the container.
- An IAM policy for those credentials that allows `neptune-db:connect` on the cluster,
  and the data actions that you need.

## Run the example

1. Clone the repository:

    ```sh
    git clone https://github.com/aerickson1337/graph-traverser.git
    ```

2. Go to the example's directory:

    ```sh
    cd graph-traverser/examples/neptune
    ```

3. Choose the AWS profile, if you do not use the default one:

    ```sh
    export AWS_PROFILE=my-profile
    ```

4. Start the example with the cluster's endpoint and region:

    ```sh
    go run . -endpoint my-cluster.cluster-xyz.us-east-1.neptune.amazonaws.com -region us-east-1
    ```

5. Open <http://localhost:8080/graph/>.

The example has these flags:

| Flag | Default | What it does |
|---|---|---|
| `-endpoint` | none, required | The cluster's endpoint, without a port. |
| `-region` | none, required | The cluster's AWS region. |
| `-port` | `8182` | The cluster's port. |
| `-listen` | `127.0.0.1:8080` | The address to serve the viewer on. |
| `-read-only` | `true` | Refuse every change. Give `-read-only=false` to allow changes. |

The example connects to `wss://` and the endpoint, with the port and `/gremlin`. Its
console runs traversals only.

## What the example does

- **It signs each connection.** `Options.Header` is a function that the viewer calls for
  each new connection to the database. The example's function gets the credentials from
  the chain, and signs the handshake for the service `neptune-db`. So the example uses
  credentials that rotate as they change, and uses no signature after it expires.
- **It accepts only an IP address or `localhost`.** The example has no login. Without
  this check, a web page could point a name of its own at the example, and read the
  graph through a visitor's browser. That is DNS rebinding:
  [Security without a login](../explanation/security.md) explains it. So open the
  example as `localhost` or by IP address.
- **It shuts down cleanly** on ++ctrl+c++, as in
  [Shut the viewer down cleanly](embed-shutdown.md).

## Use it in your own program

1. Copy the function `signer` from `examples/neptune/main.go` into your program.
2. Give its result to `viewer.New` as `Header`:

    ```go
    host := fmt.Sprintf("%s:%d", endpoint, 8182)
    v, err := viewer.New(viewer.Options{
    	URL:     "wss://" + host + "/gremlin",
    	Header:  signer(awsCfg, host),
    	Console: viewer.ConsoleTraversals, // may fail: it sends a short Groovy script. Use ConsoleOff if it does.
    })
    ```

    `awsCfg` comes from `config.LoadDefaultConfig` of the AWS SDK, with the region.

3. Mount the viewer behind your login, with a `Policy` for your roles. See
   [Give each user their own permissions](embed-permissions.md).

Behind your login, you do not need the example's check of the host name. A page that
tries DNS rebinding has none of your cookies.

## What is different on Neptune

- **No list cardinality.** Neptune has no `list` cardinality. The viewer writes `list`
  cardinality when a vertex has two rows with the same name, so give a vertex one row
  for each name.
- **Views are not tested.** Neptune takes no parameters with a query. The viewer notices
  that and writes the time of a [view](../reference/views.md) into the query. Nobody has
  tried this on Neptune.
- **No Groovy.** Neptune runs no Groovy scripts, so do not use `ConsoleScripts`. The
  example uses `ConsoleTraversals`. That console sends each traversal inside a short
  Groovy script, so it may not work on Neptune either. If the console fails, set
  `ConsoleOff`.
- **IAM only through `Header`.** The program `graph-traverser` has no way to sign. Use
  the example, or your own program.

## Check the result

1. Look at the top bar of the page. A green dot and the cluster's endpoint mean that the
   viewer reads the graph.
2. Ask the example for its connection:

    ```sh
    curl -s http://localhost:8080/graph/api/info
    ```

    The answer contains `"connected":true` and, by default, `"readOnly":true`.

## If something goes wrong

| Problem | Cause | Fix |
|---|---|---|
| `-endpoint and -region are required` | A flag is missing. | Give both. |
| The log says `neptune: no AWS credentials` | The chain of the AWS SDK found no credentials. The handshake then fails, and the page says that it cannot read the graph. | Set `AWS_PROFILE`, environment variables, or a role. |
| The page cannot read the graph, and the credentials are found | The IAM policy may not allow `neptune-db:connect`, or `-region` is not the cluster's region. | Check the IAM policy and the region. |
| The banner says `i/o timeout` or `dial tcp` | This machine cannot reach the cluster. | Run the example in the cluster's VPC, or through a tunnel. |
| The page says `open this by IP address or as localhost` | You opened the example under a host name. | Open <http://localhost:8080/graph/>, or put your login in front, and remove `local`. |
| Every change fails with `this viewer is read-only` | `-read-only` is `true` by default. | Start with `-read-only=false`. |
| A save of two rows with the same name fails | Neptune has no `list` cardinality. | Keep one row for each name. |

## Related

- [Connect to your Gremlin server](connect.md)
- [Put the viewer inside your Go service](../tutorials/embed-in-go.md)
- [Give each user their own permissions](embed-permissions.md)
- [Go package viewer](../reference/go-viewer.md)
- [Compatibility](../reference/compatibility.md)
