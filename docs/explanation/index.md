---
description: Pages that explain why graph-traverser works the way it does, and what that means for you.
---

# Explanation

These pages are for reading away from the keyboard. They do not tell you which button
to click. They explain why the viewer works the way it does: how it learns about
changes that it did not make, what its history can and cannot know, how a save avoids
undoing someone else's write, and what keeps a viewer without a login safe. Each page
weighs the choices that were made, and says what they cost.

Read them when something in the viewer surprises you, before you share it with a team,
or before you trust it with a graph that matters.

<div class="gt-cards">
<a class="gt-card" href="why/"><span class="gt-card__kicker">Start here</span><span class="gt-card__title">Why look at a graph</span><span class="gt-card__text">What query results hide, what a picture shows at once, where a picture is the wrong tool, and the loop for debugging an application.</span></a>
<a class="gt-card" href="live/"><span class="gt-card__kicker">Reading</span><span class="gt-card__title">How the viewer stays live</span><span class="gt-card__text">One read every three seconds for every open browser, requests that wait for a change, and what that costs a shared database.</span></a>
<a class="gt-card" href="history/"><span class="gt-card__kicker">Reading</span><span class="gt-card__title">What the history is</span><span class="gt-card__text">A record of what one page saw, not a log of the database. Why it merges quick changes, and marks the times nobody watched.</span></a>
<a class="gt-card" href="saving/"><span class="gt-card__kicker">Writing</span><span class="gt-card__title">How saving works</span><span class="gt-card__text">Only the properties you edited are written. How the viewer notices someone else's change, and what transactions add.</span></a>
<a class="gt-card" href="types/"><span class="gt-card__kicker">Values</span><span class="gt-card__title">Gremlin types in a browser</span><span class="gt-card__text">Why every value carries its type, why mixed types point at a bug, and what happens to Java values the viewer cannot read.</span></a>
<a class="gt-card" href="security/"><span class="gt-card__kicker">Running it</span><span class="gt-card__title">Security without a login</span><span class="gt-card__text">What keeps other websites out, what the console can do, and what to set up before you share the viewer.</span></a>
</div>

## Related

- [Tutorials](../tutorials/index.md): learn the viewer by using it.
- [How-to guides](../how-to/index.md): steps for one task at a time.
- [Reference](../reference/index.md): every option, limit and control.
