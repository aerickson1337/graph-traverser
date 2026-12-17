// The UI in a real browser. Most of these are bugs that happened once.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { edge, serve, vertex } from './server.mjs';

let browser;
before(async () => {
  // A name that is not localhost, over plain http, is how people reach this on a
  // LAN. Browsers hold back some features there, such as navigator.clipboard.
  browser = await chromium.launch({ channel: process.env.CHROME_PATH ? undefined : 'chrome', executablePath: process.env.CHROME_PATH,
    args: ['--no-sandbox', '--host-resolver-rules=MAP gt.test 127.0.0.1'] });
});
after(() => browser?.close());

const people = () => ({
  vertices: [vertex(1, 'person', { name: 'Ada', salad: 'romaine', bio: 'A long text that needs more than one line. '.repeat(6).trim() }), vertex(2, 'person', { name: 'Ben' }),
    vertex(3, 'person', { name: 'Cy' }), vertex(4, 'team', { name: 'Core' })],
  edges: [edge(10, 1, 'knows', 2, { since: 'spring' }), edge(11, 2, 'knows', 3), edge(12, 1, 'member_of', 4)],
});

/** A hub with many leaves, and more vertices than are loaded at once. */
function star(size, options) {
  const ids = Array.from({ length: size }, (_, i) => i + 1);
  return { vertices: ids.map((i) => vertex(i, 'node', { name: `n${i}` })), edges: ids.slice(1).map((i) => edge(i, Math.floor(i / 8) + 1, 'to', i)), ...options };
}

function ui(name, graph, run) {
  test(name, { timeout: 60000 }, async () => {
    const server = await serve(graph);
    const context = await browser.newContext({ viewport: { width: 1300, height: 800 } });
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.stack));
    try {
      await page.goto(`http://gt.test:${server.port}`);
      await settled(page);
      await run(page, server);
      assert.deepEqual(errors, []);
    } finally {
      await context.close();
      server.close();
    }
  });
}

const settled = async (page) => {
  await page.waitForFunction(() => !document.querySelector('#canvas').matches('.blank, .waiting') && document.querySelector('#canvas')._cyreg?.cy.nodes().length > 0, null, { timeout: 30000 });
  await page.waitForTimeout(500); // the last of the animation
};
const onCanvas = (page) => page.evaluate(() => {
  const { cy } = document.querySelector('#canvas')._cyreg;
  return cy.nodes().map((n) => ({ name: n.data('text').split(' ')[0], x: n.renderedPosition().x, y: n.renderedPosition().y, at: { ...n.position() } }));
});
async function spot(page, name) {
  const box = await page.locator('#canvas').boundingBox();
  const n = (await onCanvas(page)).find((x) => x.name === name);
  return [box.x + n.x, box.y + n.y];
}
const clickOn = async (page, name) => { await page.mouse.click(...await spot(page, name)); await page.waitForTimeout(200); };
const tab = (page, view) => page.locator(`#tabs [data-view=${view}]`).click();
const right = (page) => page.locator('#right');
const button = (page, text) => right(page).getByRole('button', { name: text, exact: true });
const find = async (page, text) => { await page.locator('#search').fill(text); await page.waitForTimeout(100); return page.locator('#hits').innerText(); };
async function choose(page, text) {
  await find(page, text);
  await page.locator('#hits [role=option]').first().waitFor();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(600);
}
async function pasted(page) {
  await page.locator('#search').fill('');
  await page.locator('#search').focus();
  await page.keyboard.press('Control+V');
  return page.locator('#search').inputValue();
}

ui('the id can be copied over plain http', people(), async (page) => {
  assert.equal(await page.evaluate(() => window.isSecureContext), false, 'this test needs an insecure address');
  await clickOn(page, 'Cy');
  await button(page, 'Copy').click();
  assert.match(await page.locator('#toasts').innerText(), /Id copied/);
  assert.equal(await pasted(page), '3');
});

const heights = (page) => page.locator('#right textarea').evaluateAll((all) => all.map((el) => [el.clientHeight, el.scrollHeight]));
const readable = (list) => list.length > 0 && list.every(([height, content]) => height >= 18 && height >= content - 2);

ui('text boxes still show their text after the pane was folded', people(), async (page, server) => {
  await clickOn(page, 'Ada');
  const at = await heights(page);
  assert.ok(readable(at), JSON.stringify(at));
  await page.locator('#right-rail').click();
  // A change from elsewhere draws the panel again while nobody can see it.
  server.graph.vertices[0] = vertex(1, 'person', { name: 'Ada', salad: 'iceberg', bio: 'Another text that needs several lines to be seen. '.repeat(5).trim() });
  await page.waitForTimeout(3600);
  await page.locator('#right-rail').click();
  await page.waitForTimeout(200);
  assert.ok(readable(await heights(page)), `after folding: ${JSON.stringify(await heights(page))}`);
});

ui('text boxes still show their text after a visit to the schema', people(), async (page) => {
  await clickOn(page, 'Ada');
  for (const view of ['schema', 'table', 'schema', 'graph']) { await tab(page, view); await page.waitForTimeout(200); }
  assert.ok(readable(await heights(page)), JSON.stringify(await heights(page)));
});

ui('a text box keeps the size it was dragged to', people(), async (page) => {
  await clickOn(page, 'Cy');
  await page.locator('#right textarea').first().evaluate((el) => { el.style.height = '120px'; });
  await page.locator('#right-rail').click();
  await page.locator('#right-rail').click();
  await page.waitForTimeout(200);
  assert.ok((await heights(page))[0][0] > 100);
});

ui('c and a click on the target make an edge', people(), async (page, server) => {
  await clickOn(page, 'Cy');
  await page.keyboard.press('c');
  await clickOn(page, 'Core');
  await right(page).locator('[name=label]').fill('joined');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const made = server.graph.edges.at(-1);
  assert.deepEqual([made.label, made.out.v, made.in.v], ['joined', '3', '4']);
});

ui('dragging the circle starts an edge, with one hint all the way', people(), async (page) => {
  await clickOn(page, 'Cy');
  const note = page.locator('#connect-note');
  const box = await page.locator('#handle').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  assert.equal(await note.isVisible(), false, 'a press alone says nothing yet');
  const [x, y] = await spot(page, 'Core');
  await page.mouse.move(x, y, { steps: 6 });
  const dragging = await note.innerText();
  await page.mouse.up();
  await button(page, 'Swap direction').waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await clickOn(page, 'Cy');
  await page.locator('#handle').click();
  assert.equal(await note.innerText(), dragging);
});

ui('search finds names and values of properties, on vertices and edges', people(), async (page) => {
  assert.match(await find(page, 'salad'), /salad: romaine/);
  assert.match(await find(page, 'since'), /Ada –knows→ Ben/);
  assert.match(await find(page, 'spring'), /since: spring/);
});

ui('search does not say nothing matches while it is still looking', star(60, { limit: 20, delay: (name) => (name === 'search' ? 1200 : 0) }), async (page) => {
  assert.match(await find(page, 'n55'), /Searching the whole graph/);
  await page.locator('#hits [role=option]').first().waitFor();
  assert.match(await page.locator('#hits').innerText(), /^n55/);
  await find(page, 'zzz');
  await page.waitForTimeout(1800);
  assert.match(await page.locator('#hits').innerText(), /Nothing matches/);
});

ui('a double click narrows a partly loaded graph to the neighbors', star(60, { limit: 20 }), async (page) => {
  await choose(page, 'n3');
  await page.mouse.dblclick(...await spot(page, 'n3'));
  await page.waitForTimeout(400);
  await settled(page);
  const names = (await onCanvas(page)).map((n) => n.name).sort();
  assert.deepEqual(names, ['n1', 'n16', 'n17', 'n18', 'n19', 'n20', 'n21', 'n22', 'n23', 'n3']);
});

// Auto-refresh asks for what is loaded. One that was asked before the neighbors came must not undo them.
ui('a slow refresh does not report new neighbors as removed', star(60, { limit: 20, delay: (name, body) => (name === 'subgraph' && !body.expand ? 2500 : 0) }), async (page) => {
  await page.waitForTimeout(3300); // a refresh is now under way
  await choose(page, 'n3');
  await button(page, 'Focus').click();
  await page.waitForTimeout(6500);
  assert.equal(await page.locator('#left .activity').count(), 0);
  assert.ok((await onCanvas(page)).some((n) => n.name === 'n23'));
});

const extent = async (page) => {
  const all = await onCanvas(page);
  const box = await page.locator('#canvas').boundingBox();
  const span = (k, size) => (Math.max(...all.map((n) => n[k])) - Math.min(...all.map((n) => n[k]))) / size;
  return { fill: Math.max(span('x', box.width), span('y', box.height)), inside: all.every((n) => n.x > 0 && n.x < box.width && n.y > 0 && n.y < box.height), box };
};

ui('large labels do not throw off fitting and centering', star(400), async (page) => {
  await page.evaluate(() => { document.querySelector('#canvas')._cyreg.cy.zoom(0.06); });
  await page.waitForTimeout(300); // labels grow to stay readable this far out
  await page.locator('#fit').click();
  await page.waitForTimeout(500);
  const { fill, inside, box } = await extent(page);
  assert.ok(inside && fill > 0.8, `fills ${fill}`);
  await page.evaluate(() => { document.querySelector('#canvas')._cyreg.cy.zoom(0.06); });
  await page.waitForTimeout(300);
  const labeled = await page.evaluate(() => document.querySelector('#canvas')._cyreg.cy.nodes('.named')[0].data('text'));
  await choose(page, labeled);
  const n = (await onCanvas(page)).find((v) => v.name === labeled);
  assert.ok(Math.hypot(n.x - box.width / 2, n.y - box.height / 2) < 3, `is at ${n.x}, ${n.y}`);
});

ui('show all puts everything back where it was', star(120), async (page) => {
  const before1 = await onCanvas(page);
  await choose(page, 'n3');
  await button(page, 'Focus').click();
  await settled(page);
  assert.ok((await onCanvas(page)).length < 20);
  await page.locator('#canvas-note').getByRole('button', { name: 'Show all' }).click();
  await settled(page);
  const now = new Map((await onCanvas(page)).map((n) => [n.name, n.at]));
  for (const n of before1) assert.ok(Math.hypot(n.at.x - now.get(n.name).x, n.at.y - now.get(n.name).y) < 1, n.name);
});

/** Shaped like a shop: 1,620 orders that share 3 shippers, 9 employees, 91 customers and 77 products. The hubs make it hard to arrange. */
function shop() {
  const { vertices } = star(1800);
  const edges = [];
  for (let order = 181; order <= 1800; order++) {
    const pick = (first, count, n) => edges.push(edge(edges.length, order, 'to', first + ((order * 7919 + n * 104729) >> 3) % count));
    pick(1, 3, 1);
    pick(4, 9, 2);
    pick(13, 91, 3);
    pick(104, 77, 4);
    pick(104, 77, 5);
  }
  return { vertices, edges };
}

ui('1,800 vertices are arranged in reasonable time, without holding up the page', shop(), async (page) => {
  const start = Date.now();
  await page.locator('#relayout').click();
  assert.equal(await page.locator('#busy').isVisible(), true);
  const worst = await page.evaluate(async () => {
    let most = 0;
    let last = performance.now();
    while (document.querySelector('#canvas').matches('.waiting')) {
      await new Promise((r) => { setTimeout(r, 10); });
      most = Math.max(most, performance.now() - last);
      last = performance.now();
    }
    return most;
  });
  assert.ok(worst < 2500, `stood still for ${Math.round(worst)} ms`);
  const took = Date.now() - start; // without a limit on its rounds the layout needs 40 seconds or more
  assert.ok(took < 20000, `took ${took} ms`);
  assert.match(await page.locator('#busy').innerText(), /1,800 vertices and 8,100 edges, ready/);
  const named = await page.evaluate(() => document.querySelector('#canvas')._cyreg.cy.nodes('.named').length);
  assert.ok(named > 5 && named < 60, `${named} labels`);
});

const actions = (page) => right(page).locator('.row').first().getByRole('button').allInnerTexts();

ui('the table offers only what makes sense without the canvas', people(), async (page) => {
  await clickOn(page, 'Ada');
  assert.deepEqual(await actions(page), ['Focus', 'Hide', 'Connect', 'Duplicate', 'Copy as JSON', 'Delete']);
  await tab(page, 'table');
  assert.deepEqual(await actions(page), ['View in graph', 'Duplicate', 'Copy as JSON', 'Delete']);
  assert.match(await right(page).innerText(), /label\s+person/);
  await button(page, 'Copy as JSON').click();
  const copied = JSON.parse(await pasted(page)); // the search box keeps it on one line
  assert.deepEqual([copied.id, copied.label, copied.properties.salad], [1, 'person', 'romaine']);
  await page.keyboard.press('Escape');
  await button(page, 'View in graph').click();
  await settled(page);
  assert.deepEqual((await onCanvas(page)).map((n) => n.name).sort(), ['Ada', 'Ben', 'Core']);
});

ui('each view has its own panes, and they can be told apart', people(), async (page) => {
  const open = async () => [await page.locator('#left').isVisible(), await page.locator('#right').isVisible()];
  const rail = page.locator('#left-rail');
  assert.deepEqual(await open(), [true, true]);
  await tab(page, 'table');
  assert.deepEqual(await open(), [false, true]);
  assert.match(await rail.innerText(), /Labels and layout/, 'a folded pane says what it is');
  await rail.click();
  assert.deepEqual(await open(), [true, true]);
  await tab(page, 'schema');
  assert.deepEqual(await open(), [false, false]);
  assert.equal(await rail.isVisible(), false);
  await page.reload();
  await tab(page, 'table');
  assert.deepEqual(await open(), [true, true], 'remembered');
});
