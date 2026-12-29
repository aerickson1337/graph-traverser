---
description: Let your own pages, such as an admin dashboard, show the viewer in an iframe, with -frame-ancestors or Options.FrameAncestors.
---

# Show it inside another page

Use this guide to show the viewer in an `<iframe>` of another page, such as an admin
dashboard with its own navigation around it. By default, no page may frame the viewer.
That stops clickjacking: a foreign page that shows the viewer, hidden, under its own
buttons, so that your clicks change the graph.

## Before you start

- Know the origin of each page that will frame the viewer: its scheme, host and port,
  such as `https://admin.example.com`. A path is not part of it.
- The viewer runs as the program, or inside your Go program. See
  [Put the viewer inside your Go service](../tutorials/embed-in-go.md).

## Allow the pages

Give the pages as a list of sources, as the `frame-ancestors` part of a
Content-Security-Policy takes them:

| Source | Allows |
|---|---|
| `'self'` | the pages of the viewer's own origin. Keep the single quotes. |
| `https://admin.example.com` | the pages of that origin. |
| `https://*.example.com` | the pages of every subdomain of `example.com`, over HTTPS. |

!!! warning
    Do not allow `*`. Every page on the internet could then frame the viewer, which is
    the clickjacking that the default stops.

=== "The program"

    1. Start the viewer with the sources, separated by spaces, in one argument:

        ```sh
        graph-traverser -url ws://localhost:8182/gremlin \
          -frame-ancestors "'self' https://admin.example.com"
        ```

    The double quotes keep the list in one argument, and keep the single quotes of
    `'self'`. In a Compose file, the variable is
    `GRAPH_TRAVERSER_FRAME_ANCESTORS: "'self' https://admin.example.com"`.

=== "Your Go program"

    1. Set `FrameAncestors`, with one source in each string:

        ```go
        v, err := viewer.New(viewer.Options{
        	URL:            "ws://localhost:8182/gremlin",
        	FrameAncestors: []string{"'self'", "https://admin.example.com"},
        })
        ```

    `viewer.New` returns an error for a string with more than one source in it, such as
    `"'self' https://admin.example.com"`.

## Send the login cookie into the frame

Skip this part if the dashboard and the viewer are on the same site, such as
`admin.example.com` and `graph.example.com`.

If the dashboard is on another site, the browser treats the frame's requests as
cross-site. It leaves out every cookie that is not `SameSite=None`. Your login then
fails inside the frame, even though it works in a tab of its own.

1. Set your login's session cookie with `SameSite=None` and `Secure`:

    ```go
    http.SetCookie(w, &http.Cookie{
    	Name:     "session",
    	Value:    token,
    	Path:     "/",
    	HttpOnly: true,
    	Secure:   true,                  // SameSite=None needs it, and HTTPS
    	SameSite: http.SameSiteNoneMode, // sent from a frame on another site
    })
    ```

Some browsers block cookies in frames of other sites even then. If you can, put the
dashboard and the viewer on one site.

## Add the frame to your page

1. Add an `<iframe>` to the dashboard's page:

    ```html
    <iframe src="https://graph.example.com/tools/graph/" title="Graph viewer"
            style="width: 100%; height: 80vh; border: 0"></iframe>
    ```

## Show a small graph in a page

A frame in the middle of a page has no room for tabs and panes. Add `?show=canvas` to the
address, before the `#`, to show the canvas alone:

1. Add the frame, with a [link](../reference/links.md) to what it shows:

    ```html
    <iframe src="/tools/graph/?show=canvas#id=1037" title="What order 1037 is joined to"
            style="width: 100%; height: 420px; border: 0"></iframe>
    ```

The frame has **Fit**, and **Open ↗**, which opens the same canvas in the whole viewer in a
new tab. **Expand**, **Back** and **Reset** show once there is a use for them.

- Nobody can change the graph in such a frame.
- Without `#`, it shows the first [view](../reference/views.md).
- It is a layout, and not access control. Whoever sees the frame can open the whole viewer.

## Check the result

1. Ask for the viewer's headers:

    ```sh
    curl -sI http://127.0.0.1:8183/ | grep -i content-security-policy
    ```

    The answer lists your sources after `frame-ancestors`:

    ```text
    Content-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'self' https://admin.example.com; base-uri 'none'; form-action 'none'
    ```

    Without the setting, it says `frame-ancestors 'none'`.

2. Open the dashboard. The frame shows the graph.

## If something goes wrong

| Problem | Cause | Fix |
|---|---|---|
| The frame stays empty, and the browser's console mentions `frame-ancestors` | The dashboard's origin is not in the list. | Add the exact origin, with its scheme and port. |
| The header says `frame-ancestors self` | The shell removed the single quotes. `self` without quotes is a host named `self`. | Write `"'self'"`, with both kinds of quotes. |
| `-frame-ancestors: frame ancestor "…": give one source` | A source holds a `;`, a `,`, or a quote other than in `'self'`. Or, in Go, one string holds two sources. | Separate the sources with spaces on the command line, and give one per string in Go. |
| The frame shows your login page, or `401` | The browser leaves the login cookie out of the frame's requests. | Set the cookie `SameSite=None` and `Secure`, or put both pages on one site. |
| The frame is refused, though the header is right | A proxy in front of the viewer adds its own `X-Frame-Options` or Content-Security-Policy. | Remove that header for the viewer's path in the proxy. |

## Related

- [Give it the colors of your site](colors.md)
- [Put the viewer inside your Go service](../tutorials/embed-in-go.md)
- [Give each user their own permissions](embed-permissions.md)
- [Go package viewer](../reference/go-viewer.md)
- [Command line and environment](../reference/options.md)
- [Security without a login](../explanation/security.md)
