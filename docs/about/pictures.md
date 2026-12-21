# Pictures and videos

Every picture and clip of the app in these docs is made from the real app, by a script.
None is drawn or edited by hand. So when the app changes, one command makes them all
again, and they show what the app does today.

## Make them again

Once, download the example datasets:

```sh
examples/datasets/fetch.sh
```

Then:

```sh
make docs-shots
```

It takes about ten minutes. It needs Docker, Go, Node with `npm ci` done, Chrome, and
ffmpeg with the `libwebp` and `libvpx-vp9` encoders. Look at the new pictures before you
commit them: `git diff --stat docs/assets` lists those that changed.

To make only some, name part of their scene:

```sh
scripts/docs-shots/run.sh first-look debug
```

## What it does

`scripts/docs-shots/run.sh`:

1. starts two Gremlin Servers in Docker: one with the example datasets, and one empty;
2. builds the viewer from this checkout, and starts one for each graph, on
   `127.0.0.1` from port 18400 (`DOCS_SHOTS_PORT` changes it);
3. runs `scripts/docs-shots/shots.mjs`, which drives Chrome through each scene;
4. stops and removes all of it at the end, also when a scene fails.

The home page's hero is a scene too (`scenes/home.mjs`). For each theme it records a clip,
`hero-light.webm` and `hero-dark.webm`, and writes a `.json` next to it: the clip's size,
where each vertex is in its first frame, and the graph as the Gremlin Console prints it.
The hero (`assets/javascripts/stage.js`) takes the pair of the page's theme. It draws the
console's lines, moves each name to its vertex, and fades into the clip at the same
places.

A scene is a short script in `scripts/docs-shots/scenes/`, written with the same helpers
as the browser tests (`test/support/app.js`). It does what a person does: it searches,
clicks, types and drags. Each scene runs twice, in the light and the dark theme. Before
a scene changes a graph, it puts that graph back as it ships, so a scene gives the same
pictures each time.

## The files

| Kind | Made as | Named |
|---|---|---|
| A picture of the screen or a part of it | a screenshot at 1.5 device pixels per CSS pixel, as WebP | `docs/assets/shots/NAME-light.webp` and `NAME-dark.webp` |
| A clip | Chrome's own screencast, as WebM (VP9), 25 frames a second, no sound | `docs/assets/clips/NAME-light.webm` and `NAME-dark.webm` |
| A clip's poster | its first frame, as WebP | `docs/assets/clips/NAME-light.webp` and `NAME-dark.webp` |

A run of every scene also removes the files that no scene makes any more. `make
docs-check` then fails if a page shows a file that is missing, or if a file is on no
page.

The pictures are in git, so building the site needs none of these tools.

## Add a picture

1. Add the steps to a scene, or a new scene, in `scripts/docs-shots/scenes/`. Call
   `s.snap(app, 'NAME')` for the whole screen, or with `{ of: '#right', fit: true }` for
   a part of it. Call `s.record(app)` and `s.clip(app, 'NAME', recording)` for a clip.
2. Run the scene: `scripts/docs-shots/run.sh NAME`.
3. Show both themes on the page, as [How these docs are written](style.md) shows.
4. Run `make docs-check`.
