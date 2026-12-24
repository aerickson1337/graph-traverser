---
description: Keep the viewer open while your application runs, see each write arrive, follow one element's changes, and save what you saw.
---

# Watch your application write

Use this guide while you develop or test a program that writes to a graph. With the
viewer open next to it, each write shows on the canvas and in the **History**, with the
old and the new value. You see what your program did, instead of what you think it did.

<figure class="gt-shot">
  <video class="only-light" src="../assets/clips/watch-live-light.webm" poster="../../assets/clips/watch-live-light.webp" preload="none" loop muted playsinline aria-label="Another program writes to the graph: a vertex glows blue as a property changes, a new vertex glows green, and a vertex disappears. Each change appears as a line in the History panel."></video>
  <video class="only-dark" src="../assets/clips/watch-live-dark.webm" poster="../../assets/clips/watch-live-dark.webp" preload="none" loop muted playsinline aria-label="Another program writes to the graph: a vertex glows blue as a property changes, a new vertex glows green, and a vertex disappears. Each change appears as a line in the History panel."></video>
  <figcaption>Writes from another program, seen as they happen.</figcaption>
</figure>

## Before you start

- Connect the viewer to the same database as your application. See
  [Connect to your Gremlin server](connect.md).
- Check that **Live** is selected, at the top left. It is, unless you cleared it before:
  the browser remembers it.

## Watch the writes

1. Open the viewer.
2. If the history is folded to one line at the bottom of the screen, click **History**.
3. Run your application, or the test or the request that you want to check.

Each change appears within about three seconds:

- An added element glows green on the canvas for a few seconds.
- A changed element glows blue.
- A removed element disappears from the canvas.

The history lists each change, newest first, with a sign:
<span class="gt-sign gt-sign--added">+</span> added,
<span class="gt-sign gt-sign--changed">~</span> changed and
<span class="gt-sign gt-sign--removed">−</span> removed. A change shows the old and the
new value, such as `age: 32 → 33`, and a change of type, such as
`total: 19.50 (string) → 19.5 (double)`. Changes you made in this page are tagged
**you**.

Click a line to select that element and show it on the canvas.

## Follow one element

1. Select the element on the canvas.
2. In the history, select **Only what is selected**.

The history lists only the changes of the selection. The right pane of a selected
element also lists its own last 20 changes, under **History**.

<figure class="gt-shot" markdown="span">
  ![The History panel: a strip with a striped band labelled not watching, and four changes. Two of them have by before the time, because they happened while the page was not watching.](../assets/shots/watch-history-light.webp#only-light){ loading=lazy }
  ![The History panel: a strip with a striped band labelled not watching, and four changes. Two of them have by before the time, because they happened while the page was not watching.](../assets/shots/watch-history-dark.webp#only-dark){ loading=lazy }
  <figcaption>Live was off for a while. The changes made then show at the end of the striped band, with <strong>by</strong> before their time.</figcaption>
</figure>

## Move through time

- Choose how far back the strip goes: **10 min**, **1 hour** or **All**.
- Click a column of the strip to go to its newest change.
- Click **‹** and **›** to step to the older or the newer change.

A striped band on the strip is a time when the page was not watching: **Live** was off,
the tab was in the background, or the database could not be reached. What changed then
shows at the end of the band. Its time starts with **by**: the change happened at that
time or before.

## Pause, and read once

- Clear **Live** to stop reading the graph. The canvas stays as it is.
- Press ++r++, or click **↻**, to read the graph once.

## Keep what you saw

The history lives in the page. A reload empties it.

- Click **Save as file** to download it as JSON, with each element before and after each
  change. Attach it to a bug report.
- Click **Clear** to start again from now.

## If something goes wrong

| Problem | Cause | Fix |
|---|---|---|
| A change does not show | The element is not loaded: the graph is larger than the limit. | Find the element, so that it is loaded. See [Work with a graph larger than the limit](large-graphs.md). |
| Only the last of two quick changes shows | The viewer reads every few seconds. It sees the state, not each write. | Read [What the history is](../explanation/history.md). |
| A red banner says **Cannot read the graph at …** | The viewer cannot reach the database. | Check the database. The viewer tries again every few seconds. |

## Related

- [What the history is](../explanation/history.md)
- [How the viewer stays live](../explanation/live.md)
- [Find and fix what your app wrote](../tutorials/debug-your-app.md)
- [`changes`](../reference/commands.md#changes): the same question in the terminal, for one run of a
  program or a test.
- [File formats](../reference/files.md): the history file.
