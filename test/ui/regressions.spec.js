// Bugs that happened once.
import { expect, people, shop, star, ui } from '../support/ui.js';
import { vertex } from '../support/stub.js';

ui('the id can be copied over plain http', people(), async (app) => {
  expect(await app.page.evaluate(() => window.isSecureContext), 'this test needs an insecure address').toBe(false);
  await app.clickOn('Cy');
  await app.button('Copy').click();
  await expect(app.toasts).toContainText('Id copied');
  expect(await app.pasted()).toBe('3');
});

/** Text boxes that are too low to show a line, or all their text. */
const squashed = (app) => app.panel.locator('textarea').evaluateAll((all) => all.map((el) => [el.clientHeight, el.scrollHeight])
  .filter(([height, content]) => height < 18 || height < content - 2));

ui('text boxes still show their text after the pane was folded', people(), async (app, server) => {
  const rail = app.page.locator('#right-rail');
  await app.clickOn('Ada');
  expect(await squashed(app)).toEqual([]);
  await rail.click();
  // A change from elsewhere draws the panel again while nobody can see it.
  const bio = 'Another text that needs several lines to be seen. '.repeat(5).trim();
  server.graph.vertices[0] = vertex(1, 'person', { name: 'Ada', salad: 'iceberg', bio });
  await expect(app.value('salad')).toHaveValue('iceberg');
  await rail.click();
  await expect(app.value('bio')).toBeVisible();
  await expect.poll(() => squashed(app)).toEqual([]);
});

ui('text boxes still show their text after a visit to the schema', people(), async (app) => {
  await app.clickOn('Ada');
  for (const view of ['schema', 'table', 'schema', 'graph']) { await app.view(view); await app.page.waitForTimeout(150); }
  expect(await squashed(app)).toEqual([]);
});

ui('a text box keeps the size it was dragged to', people(), async (app) => {
  await app.clickOn('Cy');
  await app.value('name').evaluate((el) => { el.style.height = '120px'; });
  await app.page.locator('#right-rail').click();
  await app.page.locator('#right-rail').click();
  await app.page.waitForTimeout(150);
  expect((await app.value('name').boundingBox()).height).toBeGreaterThan(100);
});

ui('c and a click on the target make an edge', people(), async (app, server) => {
  await app.clickOn('Cy');
  await app.page.keyboard.press('c');
  await app.clickOn('Core');
  await app.label().fill('joined');
  await app.page.keyboard.press('Enter');
  await expect.poll(() => server.graph.edges.at(-1).label).toBe('joined');
  const made = server.graph.edges.at(-1);
  expect([made.out.v, made.in.v]).toEqual(['3', '4']);
});

ui('dragging the circle starts an edge, with one hint all the way', people(), async (app) => {
  const note = app.page.locator('#connect-note');
  await app.clickOn('Cy');
  await app.page.locator('#handle').hover();
  await app.page.mouse.down();
  await expect(note, 'a press alone says nothing yet').toBeHidden();
  await app.page.mouse.move(...await app.spot('Core'), { steps: 6 });
  const dragging = await note.innerText();
  await app.page.mouse.up();
  await expect(app.button('Swap direction')).toBeVisible();
  await app.page.keyboard.press('Escape');
  await app.page.keyboard.press('Escape');
  await app.clickOn('Cy');
  await app.page.locator('#handle').click();
  await expect(note).toHaveText(dragging);
});

ui('search finds names and values of properties, on vertices and edges', people(), async (app) => {
  await app.find('salad');
  await expect(app.hits).toContainText('salad: romaine');
  await app.find('since');
  await expect(app.hits).toContainText('Ada –knows→ Ben');
  await app.find('spring');
  await expect(app.hits).toContainText('since: spring');
});

ui('search does not say nothing matches while it is still looking', star(60, { limit: 20, delay: (name) => (name === 'search' ? 1200 : 0) }), async (app) => {
  await app.find('n55');
  await expect(app.hits).toContainText('Searching the whole graph');
  await expect(app.hits.getByRole('option').first()).toContainText('n55'); // and not "(gone)"
  await app.find('zzz');
  await expect(app.hits).toContainText('Nothing matches');
});

ui('a double click narrows a partly loaded graph to the neighbors', star(60, { limit: 20 }), async (app) => {
  await app.choose('n3');
  await app.doubleClickOn('n3');
  expect(await app.names()).toEqual(['n1', 'n16', 'n17', 'n18', 'n19', 'n20', 'n21', 'n22', 'n23', 'n3']);
});

// Auto-refresh asks for what is loaded. One that was asked before the neighbors came must not undo them.
ui('a slow refresh does not report new neighbors as removed', star(60, { limit: 20, delay: (name, body) => (name === 'subgraph' && !body.expand ? 2500 : 0) }), async (app) => {
  await app.page.waitForTimeout(3300); // a refresh is now under way
  await app.choose('n3');
  await app.button('Focus').click();
  await app.page.waitForTimeout(6500);
  await expect(app.page.locator('#history-now')).toHaveText('Nothing has changed since this page was opened.');
  expect(await app.names()).toContain('n23');
});

ui('large labels do not throw off fitting and centering', star(400), async (app) => {
  const box = await app.page.locator('#canvas').boundingBox();
  await app.zoom(0.06);
  await app.page.waitForTimeout(300); // labels grow to stay readable this far out
  await app.fit();
  const all = await app.nodes();
  const span = (k) => Math.max(...all.map((n) => n[k])) - Math.min(...all.map((n) => n[k]));
  expect(Math.max(span('x') / box.width, span('y') / box.height)).toBeGreaterThan(0.8);
  expect(all.every((n) => n.x > 0 && n.x < box.width && n.y > 0 && n.y < box.height)).toBe(true);

  await app.zoom(0.06);
  await app.page.waitForTimeout(300);
  const labeled = await app.page.evaluate(() => document.querySelector('#canvas')._cyreg.cy.nodes('.named')[0].data('text'));
  await app.choose(labeled);
  const n = (await app.nodes()).find((v) => v.name === labeled);
  expect(Math.hypot(n.x - box.width / 2, n.y - box.height / 2)).toBeLessThan(3);
});

ui('show all puts everything back where it was', star(120), async (app) => {
  const before = await app.nodes();
  await app.choose('n3');
  await app.button('Focus').click();
  await app.settled();
  expect((await app.nodes()).length).toBeLessThan(20);
  await app.page.locator('#canvas-note').getByRole('button', { name: 'Show all' }).click();
  await app.settled();
  const now = new Map((await app.nodes()).map((n) => [n.name, n.at]));
  for (const n of before) expect(Math.hypot(n.at.x - now.get(n.name).x, n.at.y - now.get(n.name).y), n.name).toBeLessThan(1);
});

ui('1,800 vertices are arranged in reasonable time, without holding up the page', shop(), async (app) => {
  const start = Date.now();
  await app.page.locator('#relayout').click();
  await expect(app.page.locator('#busy')).toBeVisible();
  const worst = await app.page.evaluate(async () => {
    let most = 0;
    let last = performance.now();
    while (document.querySelector('#canvas').matches('.waiting')) {
      await new Promise((r) => { setTimeout(r, 10); });
      most = Math.max(most, performance.now() - last);
      last = performance.now();
    }
    return most;
  });
  expect(worst, 'longest standstill').toBeLessThan(2500);
  expect(Date.now() - start, 'without a limit on its rounds the layout needs 40 seconds or more').toBeLessThan(20_000);
  await expect(app.page.locator('#busy')).toHaveText(/1,800 vertices and 8,100 edges, ready/);
  const named = await app.page.evaluate(() => document.querySelector('#canvas')._cyreg.cy.nodes('.named').length);
  expect(named).toBeGreaterThan(5);
  expect(named).toBeLessThan(60);
});

ui('the table offers only what makes sense without the canvas', people(), async (app) => {
  await app.clickOn('Ada');
  expect(await app.actions()).toEqual(['Focus', 'Hide', 'Connect', 'Duplicate', 'Copy as JSON', 'Delete']);
  await app.view('table');
  expect(await app.actions()).toEqual(['View in graph', 'Duplicate', 'Copy as JSON', 'Delete']);
  await expect(app.panel).toContainText(/label\s*person/);
  await app.button('Copy as JSON').click();
  const copied = JSON.parse(await app.pasted()); // the search box keeps it on one line
  expect([copied.id, copied.label, copied.properties.salad]).toEqual([1, 'person', 'romaine']);
  await app.page.keyboard.press('Escape');
  await app.button('View in graph').click();
  await app.settled();
  expect(await app.names()).toEqual(['Ada', 'Ben', 'Core']);
});

ui('each view has its own panes, and they can be told apart', people(), async (app) => {
  const open = async () => [await app.sidebar.isVisible(), await app.panel.isVisible()];
  const rail = app.page.locator('#left-rail');
  expect(await open()).toEqual([true, true]);
  await rail.click();
  await expect(rail, 'a folded pane says what it is').toContainText('Labels and layout');
  expect(await open()).toEqual([false, true]);
  await app.view('table');
  expect(await open(), 'the table lists its own labels, and has properties only for a row').toEqual([false, false]);
  await expect(rail).toBeHidden();
  await app.page.locator('#view-table tbody tr', { hasText: 'Ben' }).click();
  expect(await open()).toEqual([false, true]);
  await app.page.locator('#right-rail').click();
  expect(await open(), 'its rail closes it, and lets go of the row').toEqual([false, false]);
  await app.view('schema');
  expect(await open()).toEqual([false, false]);
  await app.page.reload();
  expect(await open(), 'remembered').toEqual([false, true]);
});

ui('an id that is used again shows what it is now', people(), async (app, server) => {
  const { vertices, edges } = server.graph;
  vertices[2] = vertex(3, 'robot', { name: 'Cy' });
  edges[1] = { ...edges[1], out: edges[1].in, in: edges[1].out };
  await expect(app.sidebar).toContainText('robot');
  const ends = await app.page.evaluate(() => { const e = document.querySelector('#canvas')._cyreg.cy.getElementById('e:int:11'); return [e.data('source'), e.data('target')]; });
  expect(ends).toEqual(['v:int:3', 'v:int:2']);
});

ui('a graph that has just been opened is not pointed out as new', star(900), async (app) => {
  expect(await app.page.evaluate(() => document.querySelector('#canvas')._cyreg.cy.elements('.added').length)).toBe(0);
  await expect(app.page.locator('#history-now')).toHaveText('Nothing has changed since this page was opened.');
});

ui('picking a hit while the server still searches does not bring the list back', star(60, { limit: 20, delay: (name) => (name === 'search' ? 600 : 0) }), async (app) => {
  await app.choose('n3');
  await app.page.waitForTimeout(1200);
  await expect(app.hits).toBeHidden();
});

ui('selecting something opens the properties, even where they were folded', people(), async (app) => {
  await app.page.locator('#right-rail').click();
  await expect(app.panel).toBeHidden();
  await app.settled();
  await app.clickOn('Ben');
  await expect(app.panel).toBeVisible();
  await expect(app.title()).toHaveText('Ben');
});

ui('Export asks first, as Import does', people(), async (app) => {
  let downloads = 0;
  app.page.on('download', () => { downloads++; });
  await app.page.locator('#export').click();
  await expect(app.dialog).toContainText('all 4 vertices and 3 edges');
  await app.dialog.getByRole('button', { name: 'Cancel' }).click();
  await app.page.waitForTimeout(300);
  expect(downloads, 'nothing was downloaded').toBe(0);
  const file = app.page.waitForEvent('download');
  await app.page.locator('#export').click();
  await app.dialog.getByRole('button', { name: 'Export' }).click();
  expect((await file).suggestedFilename()).toMatch(/\.json$/);
});

ui('an empty graph offers, in the schema view, to fill it', people(), async (app, { graph }) => {
  graph.vertices.length = 0;
  graph.edges.length = 0;
  await expect.poll(() => app.page.evaluate(() => document.querySelectorAll('#canvas').length && document.querySelector('#canvas')._cyreg.cy.nodes().length)).toBe(0);
  await app.view('schema');
  await expect(app.page.locator('#view-schema h2')).toHaveText('The graph is empty');
  await app.page.getByRole('button', { name: 'Generate test data…' }).click();
  await expect(app.dialog).toContainText('Choose a file that Export schema made');
});
