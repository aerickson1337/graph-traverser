# Build and serve the docs

The site is built with [Zensical](https://zensical.org/), a static site generator. You
install it once, into a virtual environment outside the repository, then serve or build
the site from the repository root. `make` does both for you.

## What you need

- Python 3.11 or newer, and [uv](https://docs.astral.sh/uv/).
- Node 24 with `npm ci` done, for `make docs-check`.
- Go, for `make docs-check`: it builds the program of a tutorial.
- Chrome, for `make docs-check`: it looks at the site in both themes.

The Zensical version is pinned in `docs/requirements.txt`. Install that version, not the
latest one: another version may build the site differently.

## Serve the site while you edit

```sh
make docs
```

Open <http://127.0.0.1:8000/>. The server builds a page again when you save it. Stop it
with ++ctrl+c++. The first run installs Zensical into
`~/.local/share/graph-traverser-docs-tools/venv`.

| Command | What it does |
|---|---|
| `make docs` | Serves on this machine only, at <http://127.0.0.1:8000/>. |
| `make docs-lan` | Serves on every network interface, so that another machine on the network can open it. It prints the addresses. |
| `make docs-build` | Builds into `site/`, which git ignores. Strict: a broken link fails. |
| `make docs-check` | `docs-build`, then the checks below. CI runs it. |
| `make docs-install` | Installs or updates Zensical to the pinned version. |
| `make docs-shots` | Draws the pictures and clips again. See [Pictures and videos](pictures.md). |

`DOCS_PORT=8001 make docs-lan` picks another port.

!!! warning "The dev server is open to whoever can reach it"
    `make docs-lan` has no login and no TLS. Use it on a network you trust, and stop it
    when you are done.

## What the checks check

The build is strict (`strict = true` in `zensical.toml`): a link to a page or an anchor
that does not exist fails it, with the file and the line.

`make docs-check` also runs `scripts/docs-check.mjs`, which fails when:

- a page shows a picture or a clip that is not in `docs/assets`, or shows only one of
  its two themes;
- a picture or a clip in `docs/assets` is on no page;
- a page names a release of graph-traverser, or the Go version that built it, by number
  instead of `{{ version }}` or `{{ go_version }}`, or uses those without
  `render_macros: true`;
- a link or an address in the built site leads nowhere. This covers raw HTML, such as
  the cards and the videos, which Zensical does not check.

Then it builds and vets `docs/examples/graph-admin`, the program of the tutorial
[Put the viewer inside your Go service](../tutorials/embed-in-go.md). It is a Go module
of its own, built against this checkout, so a change to package `viewer` that breaks
the tutorial fails the check.

Last, it opens some pages of the built site in Chrome, in both themes
(`test/docs/theme.spec.js`). It fails when a large area keeps the colours of the other
theme, text is hard to read against its background, or a picture is that of the other
theme.

!!! warning "Links in the navigation are not checked"
    Zensical does not check the paths in the `nav` list of `zensical.toml`. When you add
    or rename a page, check that its entry names a file that exists.

## Publish the site

The GitHub mirror publishes the site to GitHub Pages when a release is tagged, `v*`
(`.github/workflows/docs.yml`). So the site describes the latest release. To publish
without a release, run the workflow by hand from the **Actions** tab.

## The version in the pages

Pages that name the latest release take it from the newest `v*` tag of the commit, so
nobody has to change them for a release. Put `render_macros: true` in the front matter of
a page, then write `{{ version }}` for `v1.2.3`, `{{ number }}` for `1.2.3`, or
`{{ minor }}` for `1.2`. `{{ go_version }}` is the Go version that built that release. The
values come from `scripts/docs_macros.py`.

Without tags, as in a shallow clone, the build fails. Fetch them, or name a version:
`DOCS_VERSION=v1.2.3 make docs-build`.

## Where things are

| Path | What it is |
|---|---|
| `zensical.toml` | the site's configuration and navigation |
| `docs/` | the pages, as Markdown |
| `docs/assets/shots/`, `docs/assets/clips/` | the pictures and clips, made by `make docs-shots` |
| `docs/assets/files/` | files that the tutorials download, such as `shop.json` |
| `docs/assets/stylesheets/`, `docs/assets/javascripts/` | the site's own styles; the home page's hero (`stage.js`, and `copy.js` for its Copy button), and the Rado graph of the 404 page (`rado.js`) |
| `docs/assets/fonts/` | the app's two typefaces, with their licenses |
| `docs/examples/graph-admin/` | the program of the Go tutorial |
| `docs-overrides/` | the templates of the home page, with its hero, and of the 404 page |
| `scripts/docs-shots/` | the scenes that make the pictures and clips |
| `scripts/docs-check.mjs` | the checks of `make docs-check` |
| `site/`, `.cache/` | the built site and Zensical's cache (not in git) |
