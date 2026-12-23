# How these docs are written

This page is for whoever writes or changes a page of these docs. It holds the rules that
keep the pages consistent. They follow [Diataxis](https://diataxis.fr/): each page does
one job for one kind of reader.

## The four kinds of page

| Section | The reader wants to | A page promises | Voice |
|---|---|---|---|
| [Tutorials](../tutorials/index.md) | learn, by doing | "Follow this, and you will be able to…" | warm, "we" and "you", one safe path |
| [How-to guides](../how-to/index.md) | get a task done | "These steps get you this result" | imperative, short steps |
| [Reference](../reference/index.md) | look something up | "Every fact, where you expect it" | neutral, tables |
| [Explanation](../explanation/index.md) | understand why | "Now it makes sense" | discursive, weighs choices |

If a page starts to do a second job, move that part to a page of its own kind and link
to it. A tutorial does not list every option. A how-to guide does not teach what a
vertex is. A reference page does not tell a story.

## A tutorial

- Start with what the reader will have at the end, with a picture of it.
- Give one path that works when followed exactly. No choices the reader cannot make yet.
- Number the steps as sections: `## 1. Open the graph`.
- After each step, say what the reader sees. Put a checkpoint after the steps that can
  go wrong: `!!! success "Check"`.
- End with "What you learned" and "Next", which links to how-to guides.

## A how-to guide

- The title is the task: "Back up and restore a graph", not "Export".
- The first paragraph says when to use the guide. "Before you start" lists what must be
  in place.
- Steps are a numbered list. One action per step.
- End with how to check the result and what to do when it fails, where the task can
  fail, then related pages. A guide of several small tasks can skip the first two.

## Sentences

Steps, warnings and reference text use the rules of Simplified Technical English:

- Write an instruction in 20 words or fewer, and a description in 25 or fewer.
- Use the imperative in steps: "Click **Save**." Not "You should click **Save**."
- Use one action in each step.
- Do not use phrasal verbs ("open", not "pull up"), semicolons, or -ing forms as verbs.
- Start a warning with the command or the condition, then give the reason.

Explanations, tutorial introductions and the home page can be warmer. They still keep
one idea in each sentence, and they never make a claim stronger than the code supports.

Leave out "simply", "just", "easy", "powerful", "seamless" and "robust". Say what the
thing does.

## Words

Use one word for one thing:

| Word | Means |
|---|---|
| the viewer | graph-traverser while it runs, and its page in the browser |
| tab | **Graph**, **Table** or **Schema** |
| view | a named part of the graph that the viewer loads instead of the whole. Never a tab |
| the canvas | the drawing of the graph in the Graph tab |
| the left pane | **Labels and layout**: the labels, their captions, and the layout settings |
| the right pane | the properties and actions of what is selected; empty, a short help |
| the bottom panels | **History** and **Console** |
| caption | the text under a vertex |
| label | a vertex's or an edge's label in the graph. Never the caption |
| select | click an element, or check a checkbox. "Clear" unchecks it. "Choose" is for a menu item or a search hit |

Write a control's name as the app shows it, in bold: **Expand**, **Reset**,
**Save as file**. Keys use the keys syntax: `++e++`, `++shift+enter++`,
`++ctrl+enter++`. Text that the reader types, property keys, values, labels and flags
are code: `customer`, `age:>30`, `-read-only`.

## Pictures and clips

Every picture of the app is made by `make docs-shots` from the real app, in the light and
the dark theme ([Pictures and videos](pictures.md)). Do not add one by hand. Show both
versions; the page shows the one of the reader's scheme:

```markdown
<figure class="gt-shot" markdown="span">
  ![The whole Northwind graph: a dense round cloud of orange order vertices.](../assets/shots/first-look-whole-light.webp#only-light){ width="1280" height="800" loading=lazy }
  ![The whole Northwind graph: a dense round cloud of orange order vertices.](../assets/shots/first-look-whole-dark.webp#only-dark){ width="1280" height="800" loading=lazy }
  <figcaption>What the caption adds to the picture.</figcaption>
</figure>
```

The alt text says what the picture shows, for a reader who cannot see it. The caption
adds what to notice.

A clip is a `<video>` for each theme, muted, looping, without sound, and with its first
frame as poster. It says `preload="none"` and not `autoplay`: `stage.js` loads and plays
it once it is on screen, so a reader never downloads the clip of the other theme:

```html
<figure class="gt-shot">
  <video class="only-light" src="../assets/clips/first-look-light.webm" poster="../../assets/clips/first-look-light.webp" preload="none" loop muted playsinline aria-label="..."></video>
  <video class="only-dark" src="../assets/clips/first-look-dark.webm" poster="../../assets/clips/first-look-dark.webp" preload="none" loop muted playsinline aria-label="..."></video>
  <figcaption>...</figcaption>
</figure>
```

Zensical rewrites a `src` like a Markdown link: write it relative to the Markdown file,
`../assets/`. It leaves `poster` and `href` in raw HTML as they are, and the browser
reads those relative to the page's address, which ends in a slash, such as
`how-to/find/`. So for a page one level down they go up two levels: `../../assets/`.

Diagrams are inline SVG drawn with the classes `gt-d-*` in
`assets/stylesheets/extra.css`, so they follow the scheme. Give every diagram a text
equivalent next to it.

## Facts

Each fact comes from the code, the tests, or a run of the app. When the code changes
what a page says, change the page in the same commit. Numbers such as limits and timings
live in [Limits and timings](../reference/limits.md). Other pages link there instead of
repeating them, apart from the one number a step needs.
