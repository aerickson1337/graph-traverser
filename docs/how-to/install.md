---
render_macros: true
description: Install graph-traverser as a binary from a release, as a Docker image, with go install, or from the source, and check the version.
---

# Install graph-traverser

Use this guide to put graph-traverser on a machine that can reach your Gremlin server.
A release has one binary for each system, with the UI inside. Nothing else needs to be
installed next to it.

| Way | Use it when |
|---|---|
| [A binary from a release](#a-binary-from-a-release) | You want the viewer on Linux, macOS or Windows. |
| [The Docker image](#the-docker-image) | Your Gremlin server runs in Docker, or you run services in containers. |
| [go install](#with-go-install) | You have Go, and want the newest release in your Go `bin` directory. |
| [From the source](#from-the-source) | You want to change the code, or build a commit that is not released. |

## Before you start

- For a binary: a 64-bit Linux, macOS or Windows, on amd64 or arm64.
- For the image: Docker, on linux/amd64 or linux/arm64.
- For `go install` and the source: Go 1.26 or newer. You do not need Node: the built UI
  is part of the repository.

## A binary from a release

The [latest release](https://github.com/aerickson1337/graph-traverser/releases/latest)
is {{ version }}. It has these files:

| System | File |
|---|---|
| Linux | `graph-traverser_{{ version }}_linux_amd64.tar.gz`, `graph-traverser_{{ version }}_linux_arm64.tar.gz` |
| macOS | `graph-traverser_{{ version }}_darwin_amd64.tar.gz` (Intel), `graph-traverser_{{ version }}_darwin_arm64.tar.gz` (Apple silicon) |
| Windows | `graph-traverser_{{ version }}_windows_amd64.exe`, `graph-traverser_{{ version }}_windows_arm64.exe` |
| All | `SHA256SUMS`, the SHA-256 checksum of each file above |

A `.tar.gz` holds a directory with the binary `graph-traverser`, `LICENSE` and
`README.md`.

=== "Linux"

    1. Set the version and your processor. Use `ARCH=arm64` on a 64-bit ARM machine.

        ```sh
        VERSION={{ version }} ARCH=amd64
        ```

    2. Download the archive and the checksums:

        ```sh
        base=https://github.com/aerickson1337/graph-traverser/releases/download/$VERSION
        curl -fLO "$base/graph-traverser_${VERSION}_linux_${ARCH}.tar.gz" -O "$base/SHA256SUMS"
        ```

    3. Check the archive against its checksum:

        ```sh
        grep "_linux_${ARCH}.tar.gz" SHA256SUMS | sha256sum -c
        ```

        The output ends with `OK`.

    4. Extract the archive:

        ```sh
        tar -xzf "graph-traverser_${VERSION}_linux_${ARCH}.tar.gz"
        ```

    5. Copy the binary to a directory in your `PATH`:

        ```sh
        sudo install -m 0755 "graph-traverser_${VERSION}_linux_${ARCH}/graph-traverser" /usr/local/bin/
        ```

    6. Start the viewer:

        ```sh
        graph-traverser -url ws://localhost:8182/gremlin
        ```

=== "macOS"

    1. Set the version and your processor. Use `ARCH=amd64` on an Intel Mac.

        ```sh
        VERSION={{ version }} ARCH=arm64
        ```

    2. Download the archive and the checksums:

        ```sh
        base=https://github.com/aerickson1337/graph-traverser/releases/download/$VERSION
        curl -fLO "$base/graph-traverser_${VERSION}_darwin_${ARCH}.tar.gz" -O "$base/SHA256SUMS"
        ```

    3. Check the archive against its checksum:

        ```sh
        grep "_darwin_${ARCH}.tar.gz" SHA256SUMS | shasum -a 256 -c
        ```

        The output ends with `OK`.

    4. Extract the archive:

        ```sh
        tar -xzf "graph-traverser_${VERSION}_darwin_${ARCH}.tar.gz"
        ```

    5. Copy the binary to a directory in your `PATH`:

        ```sh
        sudo install -m 0755 "graph-traverser_${VERSION}_darwin_${ARCH}/graph-traverser" /usr/local/bin/
        ```

    6. Start the viewer:

        ```sh
        graph-traverser -url ws://localhost:8182/gremlin
        ```

=== "Windows"

    Use PowerShell.

    1. Set the version and your processor. Use `arm64` on a 64-bit ARM machine.

        ```powershell
        $v = "{{ version }}"; $arch = "amd64"
        ```

    2. Download the program and the checksums:

        ```powershell
        $base = "https://github.com/aerickson1337/graph-traverser/releases/download/$v"
        $exe = "graph-traverser_${v}_windows_$arch.exe"
        Invoke-WebRequest "$base/$exe" -OutFile $exe
        Invoke-WebRequest "$base/SHA256SUMS" -OutFile SHA256SUMS
        ```

    3. Check the program against its checksum:

        ```powershell
        $want = (Select-String -Path SHA256SUMS -Pattern $exe -SimpleMatch).Line.Split(" ")[0]
        (Get-FileHash $exe -Algorithm SHA256).Hash -eq $want
        ```

        The output is `True`.

    4. Start the viewer:

        ```powershell
        & ".\$exe" -url ws://localhost:8182/gremlin
        ```

Open <http://localhost:8183>. The viewer starts even if the Gremlin server is not up yet.
It waits for the server, and connects again when the server restarts.

## The Docker image

The image is `ghcr.io/aerickson1337/graph-traverser`, for linux/amd64 and linux/arm64.
Its tags are `latest`, `{{ minor }}` and `{{ number }}`.

1. Download the image:

    ```sh
    docker pull ghcr.io/aerickson1337/graph-traverser:{{ number }}
    ```

2. Follow [Run it with Docker](docker.md) to start it next to your Gremlin server.

`latest` moves to each new release. Use `{{ number }}` to stay on one release, or `{{ minor }}` to get
its fixes.

## With go install

1. Install the newest release:

    ```sh
    go install github.com/aerickson1337/graph-traverser@latest
    ```

2. Start the viewer:

    ```sh
    "$(go env GOPATH)/bin/graph-traverser" -url ws://localhost:8182/gremlin
    ```

If `$(go env GOPATH)/bin` is in your `PATH`, `graph-traverser` alone is enough. A
binary from `go install` reports the release it was built from.

## From the source

1. Clone the repository:

    ```sh
    git clone https://github.com/aerickson1337/graph-traverser.git
    ```

2. Go to its directory:

    ```sh
    cd graph-traverser
    ```

3. Build the binary:

    ```sh
    make build
    ```

    `make build` writes `./graph-traverser`, and puts the output of `git describe` into
    it as the version. Without `make`, `go build .` writes the same binary, with a
    version that Go makes from the commit.

4. Start the viewer:

    ```sh
    ./graph-traverser -url ws://localhost:8182/gremlin
    ```

To change the UI, see the Develop section of the `README.md` in the repository.

## Check a release against the source

Releases are reproducible: the same commit and the same Go version build the same bytes.
So you can check that a download comes from the source it claims. Do this on Linux, with
GNU `tar`.

1. Clone the repository, as in [From the source](#from-the-source).
2. Go to its directory.
3. Check out the tag of the release:

    ```sh
    git checkout {{ version }}
    ```

4. Find the Go version of the release: the `go-version` in
   `.github/workflows/release.yml`.
5. Build the release files with that Go version, here {{ go_version }}:

    ```sh
    GOTOOLCHAIN=go{{ go_version }} make release VERSION={{ version }}
    ```

6. Compare your checksums with the downloaded `SHA256SUMS`:

    ```sh
    diff .build/release/SHA256SUMS /path/to/downloaded/SHA256SUMS
    ```

No output means the files are the same.

## Check the result

1. Print the version:

    ```sh
    graph-traverser -version
    ```

    A release prints its tag, such as `{{ version }}`. For the image, run
    `docker run --rm ghcr.io/aerickson1337/graph-traverser:{{ number }} -version`.

2. Start the viewer.
3. Look for a line like this in its output, after the date and time:

    ```text
    INFO graph-traverser is ready open=http://127.0.0.1:8183 gremlin=ws://localhost:8182/gremlin read_only=false
    ```

4. Open <http://localhost:8183>. With the Gremlin server up, the top bar shows its
   address, with a green dot.

## If something goes wrong

| Problem | Cause | Fix |
|---|---|---|
| `sha256sum` or `shasum` says `FAILED` | The download is broken, or not the file of the release. | Delete the file, and download it again. Do not run a file that fails the check. |
| `grep` prints nothing, and the check says it has no lines | `VERSION` or `ARCH` does not match a file of the release. | Compare the names with the list on the release page. |
| macOS refuses to open the binary | It came through a browser, and the binary is not signed with an Apple developer ID. | Use `curl` as in the steps, or run `xattr -d com.apple.quarantine graph-traverser`. |
| `command not found: graph-traverser` | The binary is not in a directory of your `PATH`. | Start it with its full path, or add `$(go env GOPATH)/bin` to `PATH`. |
| `go install` says that it requires a newer Go | Your Go is older than 1.26, and cannot fetch a newer toolchain. | Install Go 1.26 or newer. |
| `-version` prints `dev` | The binary was built without the repository's history, such as from an archive of the source. | Use `make build` in a clone, or a release. |
| The page shows a hollow red ring and **Cannot read the graph at …** | The viewer runs, but cannot reach the Gremlin server. | Follow [Connect to your Gremlin server](connect.md). |

## Related

- [Connect to your Gremlin server](connect.md)
- [Run it with Docker](docker.md)
- [Command line and environment](../reference/options.md): every flag and environment variable.
- [Compatibility](../reference/compatibility.md): the Gremlin servers it is tested with.
- [Explore your first graph](../tutorials/first-look.md): a first session with example data.
