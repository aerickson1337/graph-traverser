---
template: home.html
title: graph-traverser
description: Browse, edit and watch a live Gremlin graph in your browser. One binary, with the UI inside.
hide:
  - navigation
  - toc
---

<h2 class="gt-home-h2">What you can do with it</h2>
<p class="gt-home-lede">Point it at a Gremlin Server, open the page, and your graph is there: every vertex with its label's colour and shape, every edge with its direction. Then:</p>

<div class="gt-tour" markdown>
<div class="gt-tour__item">
<div class="gt-tour__media"><video class="only-light" src="assets/clips/first-look-light.webm" poster="assets/clips/first-look-light.webp" preload="none" loop muted playsinline aria-label="A search for a customer, a double-click that shows only its orders, and Expand on one order that adds its products."></video><video class="only-dark" src="assets/clips/first-look-dark.webm" poster="assets/clips/first-look-dark.webp" preload="none" loop muted playsinline aria-label="A search for a customer, a double-click that shows only its orders, and Expand on one order that adds its products."></video></div>
<div class="gt-tour__body"><h3 class="gt-tour__title">Find it, then follow it</h3><p class="gt-tour__text">Search by any label, id or value, or by <code>unitPrice:&gt;50</code>. Double-click to see a vertex with its neighbours, and expand one step at a time.</p><a class="gt-tour__link" href="tutorials/first-look/">Explore your first graph →</a></div>
</div>
<div class="gt-tour__item">
<div class="gt-tour__media"><video class="only-light" src="assets/clips/watch-live-light.webm" poster="assets/clips/watch-live-light.webp" preload="none" loop muted playsinline aria-label="Another program writes to the graph: a vertex glows blue, a new one glows green, and the History lists each change."></video><video class="only-dark" src="assets/clips/watch-live-dark.webm" poster="assets/clips/watch-live-dark.webp" preload="none" loop muted playsinline aria-label="Another program writes to the graph: a vertex glows blue, a new one glows green, and the History lists each change."></video></div>
<div class="gt-tour__body"><h3 class="gt-tour__title">Watch your application write</h3><p class="gt-tour__text">Changes from any program show within seconds: green for added, blue for changed. The history keeps the old and the new value, and what was removed.</p><a class="gt-tour__link" href="how-to/watch-app/">Watch your application write →</a></div>
</div>
<div class="gt-tour__item">
<div class="gt-tour__media"><img class="only-light" src="assets/shots/debug-schema-light.webp#only-light" alt="The Schema view of a shop: three labels, a warning on order, and a placed edge that goes both ways." loading="lazy"><img class="only-dark" src="assets/shots/debug-schema-dark.webp#only-dark" alt="The Schema view of a shop: three labels, a warning on order, and a placed edge that goes both ways." loading="lazy"></div>
<div class="gt-tour__body"><h3 class="gt-tour__title">See the bugs in the shape</h3><p class="gt-tour__text">The Schema view draws labels instead of elements. A number stored as text, or an edge drawn the wrong way round, stands out without a query.</p><a class="gt-tour__link" href="tutorials/debug-your-app/">Find and fix what your app wrote →</a></div>
</div>
<div class="gt-tour__item">
<div class="gt-tour__media"><img class="only-light gt-tour__pane" src="assets/shots/first-look-order-light.webp#only-light" alt="An order's properties: freight as bigdecimal, dates as date, the rest as string." loading="lazy"><img class="only-dark gt-tour__pane" src="assets/shots/first-look-order-dark.webp#only-dark" alt="An order's properties: freight as bigdecimal, dates as date, the rest as string." loading="lazy"></div>
<div class="gt-tour__body"><h3 class="gt-tour__title">Manually edit the graph</h3><p class="gt-tour__text">Every value shows its Gremlin type, from <code>int</code> to <code>bigdecimal</code>, and keeps it. An edit writes only what you changed, and asks before it overwrites.</p><a class="gt-tour__link" href="how-to/properties/">Edit properties and their types →</a></div>
</div>
<div class="gt-tour__item">
<div class="gt-tour__media"><img class="only-light" src="assets/shots/console-table-light.webp#only-light" alt="The console with a query and its results as a table of names, prices and stock." loading="lazy"><img class="only-dark" src="assets/shots/console-table-dark.webp#only-dark" alt="The console with a query and its results as a table of names, prices and stock." loading="lazy"></div>
<div class="gt-tour__body"><h3 class="gt-tour__title">Ask Gremlin, see the answer</h3><p class="gt-tour__text">A console with suggestions for steps, labels and keys. Results come as a table, and one click puts the vertices they hold on the canvas.</p><a class="gt-tour__link" href="how-to/console/">Run Gremlin in the console →</a></div>
</div>
<div class="gt-tour__item">
<div class="gt-tour__media"><img class="only-light" src="assets/shots/testdata-graph-light.webp#only-light" alt="A graph filled with hundreds of made-up customers, orders and teas." loading="lazy"><img class="only-dark" src="assets/shots/testdata-graph-dark.webp#only-dark" alt="A graph filled with hundreds of made-up customers, orders and teas." loading="lazy"></div>
<div class="gt-tour__body"><h3 class="gt-tour__title">Back up, restore, make up data</h3><p class="gt-tour__text">Export and import GraphSON to explore, investigate, or share. Export a schema from data your app generates, or bring your own and fill a graph with test data that follows it.</p><a class="gt-tour__link" href="how-to/test-data/">Fill a graph with test data →</a></div>
</div>
</div>

<h2 class="gt-home-h2">Who it is for</h2>

<div class="gt-who" markdown>
<div class="gt-who__item" style="--gt-who: #1f74d1" markdown>
<h3>You write an app that writes to a graph</h3>
<p>Stop picturing what your code wrote. Watch it write, then check the shape of the data.</p>

- [Find and fix what your app wrote](tutorials/debug-your-app.md)
- [Watch your application write](how-to/watch-app.md)
- [Why look at a graph](explanation/why.md)
</div>
<div class="gt-who__item" style="--gt-who: #008a72" markdown>
<h3>You explore a graph</h3>
<p>Search, follow, compare, and change a value without writing a query.</p>

- [Explore your first graph](tutorials/first-look.md)
- [Find vertices and edges](how-to/find.md)
- [Make a busy graph readable](how-to/readable.md)
</div>
<div class="gt-who__item" style="--gt-who: #d4560f" markdown>
<h3>You run it for a team</h3>
<p>One binary or one image, next to your Gremlin Server, locked down as far as you need.</p>

- [Install graph-traverser](how-to/install.md)
- [Share it on your network](how-to/share-lan.md)
- [Security without a login](explanation/security.md)
</div>
<div class="gt-who__item" style="--gt-who: #6a4ce2" markdown>
<h3>You build Go services</h3>
<p>The whole viewer is an <code>http.Handler</code>. Mount it behind your login, with your roles.</p>

- [Put the viewer inside your Go service](tutorials/embed-in-go.md)
- [Give each user their own permissions](how-to/embed-permissions.md)
- [Go package viewer](reference/go-viewer.md)
</div>
</div>

<h2 class="gt-home-h2">Find your way in these docs</h2>

<div class="gt-quad">
<a class="gt-quad__item" href="tutorials/"><span class="gt-quad__kicker">Learn by doing</span><span class="gt-quad__title">Tutorials</span><span class="gt-quad__text">Four lessons on real data, from your first graph to the viewer inside your own service.</span></a>
<a class="gt-quad__item" href="how-to/"><span class="gt-quad__kicker">Get a task done</span><span class="gt-quad__title">How-to guides</span><span class="gt-quad__text">Short steps for one task each: find, edit, watch, back up, install, share, embed.</span></a>
<a class="gt-quad__item" href="reference/"><span class="gt-quad__kicker">Look it up</span><span class="gt-quad__title">Reference</span><span class="gt-quad__text">Every control, key, flag, type, file format, limit and endpoint.</span></a>
<a class="gt-quad__item" href="explanation/"><span class="gt-quad__kicker">Understand why</span><span class="gt-quad__title">Explanation</span><span class="gt-quad__text">How it stays live, what the history is, how saving works, and how it stays safe without a login.</span></a>
</div>

<div class="gt-start" markdown>
<div>
<h2>Try it in two lines</h2>
<p>Against a Gremlin Server on this machine, on port 8182. Then open <a href="http://localhost:8183">http://localhost:8183</a>. Other ways, from a release binary to a Docker image, are in <a href="how-to/install/">Install graph-traverser</a>. Or follow the <a href="tutorials/first-look/">first tutorial</a>, which brings five example graphs.</p>
</div>
<div class="gt-start__code"><span class="gt-start__dim"># install it with Go, or download a release</span>
go install github.com/aerickson1337/graph-traverser@latest

<span class="gt-start__dim"># and point it at your Gremlin Server</span>
graph-traverser -url ws://localhost:8182/gremlin</div>
</div>
