// Which parts of the page there are: for who can only read, for what is hidden, on a phone, and in a small frame.
import { test } from '@playwright/test';
import { App } from '../support/app.js';
import { expect, people, star, ui } from '../support/ui.js';
import { serve } from '../support/stub.js';

const READER = { readOnly: true, console: 'off', import: false, generate: false };
/** What the Go package says to who may not edit. */
const EMBEDDED = { ...READER, url: '', hidden: ['export', 'address'] };

const visible = (app, ids) => app.page.evaluate((all) => all.filter((q) => document.querySelector(q)?.checkVisibility()), ids);

ui('who can only read gets no more than there is a use for', { ...people(), info: EMBEDDED }, async (app, { graph }) => {
  expect(await visible(app, ['#conn', '#refresh', '#import', '#export', '#console-toggle', '[data-view=views]', '#right', '#right-rail', '#expand', '#connect', '#back', '#show-all'])).toEqual([]);
  expect(await visible(app, ['#auto', '#left', '#history', '#relayout', '#fit', '#share', '[data-view=table]', '[data-view=schema]'])).toHaveLength(8);
  await app.clickOn('Ada');
  await expect(app.title()).toHaveText('Ada');
  await expect(app.fact('salad')).toHaveText('romaine');
  await expect(app.panel.locator('input, select, textarea')).toHaveCount(0);
  graph.vertices[0].props[1].value.v = 'butterhead';
  await expect(app.fact('salad'), 'what changes is shown').toHaveText('butterhead');
  await app.page.keyboard.press('Escape');
  await expect(app.panel).toBeHidden();
  await app.page.locator('#auto').uncheck();
  await expect(app.page.locator('#refresh'), 'it does not look by itself now').toBeVisible();
});

ui('the pane that opens does not get in the way of a double click', { ...people(), info: EMBEDDED }, async (app) => {
  await app.doubleClickOn('Cy');
  await expect.poll(() => app.names()).toEqual(['Ben', 'Cy']);
  await expect(app.title()).toHaveText('Cy');
});

ui('without the address, the page still asks only once what the viewer is', { ...people(), info: EMBEDDED }, async (app) => {
  let asked = 0;
  app.page.on('request', (r) => { if (r.url().endsWith('/api/info')) asked++; });
  for (let i = 0; i < 3; i++) { await app.page.keyboard.press('r'); await app.page.waitForTimeout(150); }
  expect(asked).toBe(0);
});

ui('hidden parts are not there', { ...people(), info: { hidden: ['table', 'schema', 'history'] } }, async (app) => {
  await expect(app.page.locator('#tabs [data-view=views]')).toBeVisible();
  expect(await visible(app, ['[data-view=table]', '[data-view=schema]', '#dock'])).toEqual([]);
  await app.page.locator('#console-toggle').click();
  await expect(app.page.locator('#console')).toBeVisible();
  expect(await visible(app, ['#history'])).toEqual([]);
  const [dock, own] = await Promise.all(['#dock', '#console'].map((q) => app.page.locator(q).boundingBox()));
  expect(own.width, 'the console has the whole width').toBeCloseTo(dock.width, 0);
  await app.page.locator('#console-toggle').click();
  await expect(app.page.locator('#dock')).toBeHidden();
  await app.page.locator('#export').click();
  await expect(app.dialog).not.toContainText('Schema tab');
});

/** Where the search begins, and where the graph does. */
const starts = (app) => app.page.evaluate(() => ['#top .search', '#center'].map((q) => document.querySelector(q).getBoundingClientRect().left));

ui('without the address, the name of the viewer keeps the search above the graph', { ...people(), info: EMBEDDED }, async (app) => {
  await expect(app.page.locator('#brand')).toHaveText('graph-traverser');
  await app.page.locator('#auto').uncheck();
  await expect(app.page.locator('#refresh')).toBeVisible();
  const [search, graph] = await starts(app);
  expect(search).toBe(graph);
  expect(await app.page.locator('#brand span').evaluate((e) => e.scrollWidth <= e.clientWidth), 'the whole name can be read').toBe(true);
  await app.page.setViewportSize({ width: 390, height: 664 });
  await app.page.locator('#more').click();
  await expect(app.page.locator('#auto')).toBeVisible();
  await expect(app.page.locator('#brand'), 'there is no room to keep').toBeHidden();
});

ui('with the address, the name of the viewer is not there', people(), async (app) => {
  await expect(app.page.locator('#conn')).toBeVisible();
  await expect(app.page.locator('#brand')).toBeHidden();
});

const named = (page) => page.replace('<div id="brand">', '<div id="brand" class="own">').replace('<span>graph-traverser</span>', '<span>The graph of a site with a long name</span>');

ui('the name of a site is there with the address too', { ...people(), dress: named }, async (app) => {
  await expect(app.page.locator('#conn')).toBeVisible();
  await expect(app.page.locator('#brand')).toBeVisible();
});

ui('a long name leaves the search above the graph, and is there on a phone', { ...people(), info: EMBEDDED, dress: named }, async (app) => {
  const [search, graph] = await starts(app);
  expect(search).toBe(graph);
  await app.page.setViewportSize({ width: 390, height: 664 });
  await app.page.locator('#more').click();
  await expect(app.page.locator('#brand')).toBeVisible();
});

ui('a single tab is no choice', { ...people(), info: { ...EMBEDDED, hidden: ['table', 'schema'] } }, async (app) => {
  await expect(app.page.locator('#tabs')).toBeHidden();
  await app.page.setViewportSize({ width: 390, height: 664 });
  await expect(app.page.locator('#tab-pick')).toBeHidden();
});

/* a small frame */

ui('?show=canvas is the canvas and its tools', { ...star(120, { limit: 40 }), open: false }, async (app, { port }) => {
  await app.page.setViewportSize({ width: 720, height: 420 });
  await app.open(`http://gt.test:${port}/?show=canvas#id=3`);
  const box = await app.page.locator('#canvas').boundingBox();
  expect([box.width, box.height]).toEqual([720, 420]);
  expect(await app.page.locator('button:visible, a:visible').allInnerTexts()).toEqual([expect.stringContaining('Expand'), expect.stringContaining('Fit'), expect.stringContaining('Back'), expect.stringContaining('Reset'), 'Open ↗']);
  const before = await app.names();
  const [other] = before.filter((n) => n !== 'n3');
  await app.clickOn(other);
  await app.page.keyboard.press('e');
  await expect.poll(async () => (await app.names()).length).toBeGreaterThan(before.length);
  await app.page.mouse.dblclick(4, 400); // on nothing: there is no form to add a vertex with
  await expect(app.panel).toBeHidden();
  const shown = await app.names();
  const [whole] = await Promise.all([app.page.waitForEvent('popup'), app.page.locator('#open-full').click()]);
  await whole.waitForURL(/#/);
  const full = new App(whole);
  await full.settled();
  expect(new URL(whole.url()).search).toBe('');
  await expect(full.search).toBeVisible();
  await expect.poll(() => full.names(), 'the whole viewer shows the same').toEqual(shown);
});

ui('a frame starts with the view of its page, and not with the one opened last', { ...people(), open: false, info: { views: [{ name: 'All', whole: true }, { name: 'Some', start: ['g.V()'], gives: (g) => g.vertices.slice(0, 2).map((v) => v.id) }] } }, async (app, { port }) => {
  await app.open(`http://gt.test:${port}/#view=Some`);
  await app.page.locator('#open-view').selectOption('All');
  await app.settled();
  await app.page.locator('#open-view').selectOption('Some');
  await expect.poll(() => app.names()).toHaveLength(2);
  await app.open(`http://gt.test:${port}/?show=canvas`);
  await expect.poll(() => app.names()).toHaveLength(4);
});

/* a phone */

/** Runs a test on a page with fingers for a mouse. */
function phone(name, size, graph, run) {
  test(name, async ({ browser }) => {
    const server = await serve(graph);
    const context = await browser.newContext({ viewport: size, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
    const app = new App(await context.newPage());
    try {
      await app.open(`http://gt.test:${server.port}`);
      await run(app, server);
      expect(app.errors).toEqual([]);
    } finally { await context.close(); server.close(); }
  });
}

const share = (app) => app.page.evaluate(() => { const r = document.querySelector('#canvas').getBoundingClientRect(); return (r.width * r.height) / innerWidth / innerHeight; });
const tap = async (app, name) => app.page.touchscreen.tap(...await app.spot(name));

phone('on a phone the graph has most of the screen, and the buttons fit a thumb', { width: 390, height: 664 }, { ...people(), info: EMBEDDED }, async (app) => {
  expect(await share(app)).toBeGreaterThan(0.75);
  const small = await app.page.evaluate(() => [...document.querySelectorAll('button, select, input[type=search]')].filter((e) => e.checkVisibility() && e.getBoundingClientRect().height < 40).map((e) => e.id || e.innerText));
  expect(small).toEqual([]);
  await tap(app, 'Ada');
  await expect(app.title()).toHaveText('Ada');
  await app.page.waitForTimeout(400);
  expect(await share(app)).toBeGreaterThan(0.4);
  const [x, y] = await app.spot('Ada');
  const box = await app.page.locator('#canvas').boundingBox();
  expect(x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height, 'what was tapped stays in sight').toBe(true);
  await app.panel.getByRole('button', { name: 'Close' }).tap();
  await expect(app.panel).toBeHidden();
  await app.page.locator('#labels-toggle').tap();
  await expect(app.sidebar).toContainText('person');
  await app.sidebar.getByText('team', { exact: true }).tap();
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Cy']);
  await app.page.locator('#labels-toggle').tap();
  await expect(app.sidebar).toBeHidden();
  await app.page.locator('#tab-pick').selectOption('Table');
  await expect(app.page.locator('#view-table')).toContainText('romaine');
});

phone('on a phone the pane leaves the graph as large as it was, and gives it all back', { width: 390, height: 664 }, { ...star(60), info: EMBEDDED }, async (app) => {
  const zoom = () => app.page.evaluate(() => document.querySelector('#canvas')._cyreg.cy.zoom());
  const [all, before] = [await zoom(), await app.nodes()];
  await tap(app, before[0].name);
  await expect(app.panel).toBeVisible();
  await expect(app.panel.locator('.facts'), 'what one looks for is in sight').toBeInViewport({ ratio: 1 });
  expect(await zoom()).toBeCloseTo(all, 3);
  await app.panel.getByRole('button', { name: 'Close' }).tap();
  await expect(app.panel).toBeHidden();
  await expect.poll(async () => { const now = await app.nodes(); return Math.hypot(now[0].x - before[0].x, now[0].y - before[0].y); }).toBeLessThan(2);
});

phone('a double tap goes into a vertex, also where the pane opens', { width: 390, height: 664 }, { ...people(), info: EMBEDDED }, async (app) => {
  const lowest = (await app.nodes()).sort((a, b) => b.y - a.y)[0].name;
  const at = await app.spot(lowest);
  await Promise.all([1, 2].map(() => app.page.touchscreen.tap(...at))); // with nothing between them that takes time
  await expect(app.page.locator('#back'), 'there is a step to go back').toBeVisible();
  await expect(app.title()).toHaveText(lowest);
});

phone('what is used less is behind a button', { width: 390, height: 664 }, people(), async (app) => {
  expect(await visible(app, ['#auto', '#export', '#theme', '#dock', '.help'])).toEqual([]);
  await expect(app.button('New vertex')).toBeVisible();
  await app.page.locator('#more').tap();
  expect(await visible(app, ['#auto', '#refresh', '#console-toggle', '#import', '#export', '#theme', '#history-open'])).toHaveLength(7);
  await app.page.locator('#history-open').tap();
  await expect(app.page.locator('#history-list')).toBeVisible();
  await expect(app.page.locator('#export'), 'it closes once something is chosen').toBeHidden();
  await app.page.locator('#history-toggle').tap();
  await expect(app.page.locator('#dock')).toBeHidden();
  await app.button('New vertex').tap();
  await expect(app.label()).toBeVisible();
});

phone('a phone on its side has the pane beside the graph', { width: 750, height: 342 }, { ...people(), info: EMBEDDED }, async (app) => {
  expect(await share(app)).toBeGreaterThan(0.7);
  await tap(app, 'Ada');
  await expect(app.panel).toBeVisible();
  const [canvas, pane] = await Promise.all(['#canvas', '#right'].map((q) => app.page.locator(q).boundingBox()));
  expect(pane.x).toBeGreaterThan(canvas.x + canvas.width);
  expect(pane.y + pane.height).toBeLessThanOrEqual(342);
});

/* rings */

ui('the graph can be arranged in rings around what is selected', star(60), async (app) => {
  const far = async (from, names) => { const all = await app.nodes(); const at = (n) => all.find((x) => x.name === n).at; return names.map((n) => Math.round(Math.hypot(at(n).x - at(from).x, at(n).y - at(from).y))); };
  await app.choose('n1');
  await app.sidebar.getByLabel('Arrange as').selectOption('Rings');
  await app.settled();
  const near = ['n2', 'n5', 'n7'];
  expect(new Set(await far('n1', near)).size, 'its neighbors are all as far from it').toBe(1);
  expect((await far('n1', ['n20']))[0]).toBeGreaterThan((await far('n1', near))[0]);
  await app.choose('n4');
  await app.page.keyboard.press('a');
  await app.settled();
  expect(new Set(await far('n4', ['n1', 'n24', 'n30'])).size, 'Arrange puts what is selected now in the middle').toBe(1);
  await app.page.reload();
  await app.settled();
  await expect(app.sidebar.getByLabel('Arrange as'), 'it is remembered').toHaveValue('rings');
});
