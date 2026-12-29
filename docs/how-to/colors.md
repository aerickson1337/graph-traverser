---
description: Give the viewer the colors, the name and the logo of your own site, and labels colors of their own, with -theme, -title and -logo or the Go options.
---

# Give it the colors of your site

Use this guide when the viewer is part of a site with colors of its own. You give at most
four colors, and the viewer makes the others from them, such as those of lines, fields and
quiet text. You can also give each label of vertices a color, and put your name and logo at
the start of the top bar.

## Set the colors

=== "The program"

    1. Make a file `theme.json`:

        ```json
        {
          "dark": {
            "background": "#0b0f14",
            "panel": "#141b23",
            "text": "#eef2f6",
            "accent": "#f47230"
          },
          "labels": { "order": "#f47230", "customer": "#9085e9" }
        }
        ```

    2. Start the viewer with it:

        ```sh
        graph-traverser -url ws://localhost:8182/gremlin -theme theme.json
        ```

=== "Your Go program"

    1. Set `Theme`:

        ```go
        v, err := viewer.New(viewer.Options{
        	URL: "ws://localhost:8182/gremlin",
        	Theme: viewer.Theme{
        		Dark: viewer.Colors{
        			Background: "#0b0f14",
        			Panel:      "#141b23",
        			Text:       "#eef2f6",
        			Accent:     "#f47230",
        		},
        		Labels: map[string]string{"order": "#f47230", "customer": "#9085e9"},
        	},
        })
        ```

| Color | Is |
|---|---|
| Background | Behind the graph |
| Panel | The bars, the panes and the dialogs |
| Text | All text, and the outline of what is selected |
| Accent | The main button of a place, and what is chosen |

Leave out a color to keep the viewer's own. If your site has a brand color and a plain
background, the accent alone is often enough.

## Choose light, dark or both

| You give | People see |
|---|---|
| only `dark`, or only `light` | always that one. **◐** is not there. |
| both | what their system asks for. They can switch with **◐**. |
| neither, only `labels` | the viewer's own light and dark |

To keep both, and change the accent of each, give `light` and `dark` an accent.

## Choose colors for labels

A label with a color has it in light and in dark. Take one that shows on both backgrounds.
The other labels keep a color of the viewer, but none that looks like one of yours. The
shape of a label does not change.

## Add your name and logo {#name}

=== "The program"

    ```sh
    graph-traverser -url ws://localhost:8182/gremlin -title "My shop" -logo logo.svg
    ```

=== "Your Go program"

    ```go
    //go:embed logo.svg
    var logo []byte

    v, err := viewer.New(viewer.Options{
    	URL:   "ws://localhost:8182/gremlin",
    	Title: "My shop",
    	Logo:  logo,
    })
    ```

They are at the start of the top bar, and in the browser tab. The logo is optional. It can
be SVG, PNG, JPEG, WebP or GIF, of at most 100 KB, and is shown 20 pixels high.

Without a title, the top bar starts with the address of the database. Where the address is
[hidden](../reference/options.md#hidden-parts), it starts with the name of the viewer.

## Check the result

Open the viewer, and select a vertex. The bars, the panes and the graph have your colors.

The viewer does not start with text that is hard to read. The error says which colors, and
the contrast that they need. The [accessibility guidelines](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
of the W3C ask for the same contrast, 4.5.

## If something goes wrong

| You see | Do this |
|---|---|
| `"orange" is not a color such as #1f74d1` | Write the color as `#` and 6 digits, or 3. Names and `rgb()` do not work. |
| `the text ... must be lighter than the panel ...` | Those are light colors under `dark`. Move them to `light`. |
| `the text ... is hard to read on the ...` | Make the text lighter or darker, away from the color behind it. |
| `a logo needs a title next to it` | Set the title too. |
| `the logo needs xmlns=...` | Add `xmlns="http://www.w3.org/2000/svg"` to the `<svg>` tag of the file. |
| the old colors | Reload the page. |

## Related

- [Show it inside another page](frame.md)
- [Go package viewer](../reference/go-viewer.md#options)
- [Command line and environment](../reference/options.md#flags)
