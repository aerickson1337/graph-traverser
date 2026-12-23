// The pictures and clips of the four tutorials.
import { expect } from '@playwright/test';
import { beat, glide, resetModern } from '../lib.mjs';
import { liveChanges } from './home.mjs';

/** Explore your first graph: Northwind, from the whole graph to one order. */
const firstLook = {
  name: 'first-look',
  async run(s) {
    const app = await s.open('northwind');
    await s.snap(app, 'first-look-whole');
    await app.sidebar.getByLabel('order').first().uncheck();
    await app.settled();
    await s.snap(app, 'first-look-no-orders');
    await app.sidebar.getByLabel('order').first().check();
    await app.settled();
    await app.find('alfreds');
    await app.hits.getByRole('option').first().waitFor();
    await s.snapSearch(app, 'first-look-search');
    await app.page.keyboard.press('Enter');
    await app.page.waitForTimeout(400);
    await app.settled();
    await s.snap(app, 'first-look-selected', { of: '#right', fit: true });
    await app.doubleClickOn('Alfreds Futterkiste');
    await app.fit();
    await s.snap(app, 'first-look-focus');
    await app.clickOn('order 10643');
    await s.snap(app, 'first-look-order', { of: '#right', fit: true });
    await app.page.keyboard.press('e');
    await app.page.waitForTimeout(500);
    await app.settled();
    await app.fit();
    await app.clickOn('order 10643');
    await s.snap(app, 'first-look-expand');
    await app.view('table');
    await app.page.locator('#view-table .table-labels button', { hasText: 'product' }).click();
    await app.page.locator('#view-table th').getByRole('button', { name: 'unitPrice' }).click();
    await app.page.locator('#view-table th').getByRole('button', { name: 'unitPrice' }).click();
    await s.snap(app, 'first-look-table');
  },
};

/** The same path as a short clip: search, focus, expand, back. */
const firstLookClip = {
  name: 'first-look-clip',
  async run(s) {
    const app = await s.open('northwind', { video: true });
    await expect(app.page.locator('#busy-text')).toHaveText(/ready$/, { timeout: 60_000 });
    await app.settled();
    const rec = await s.record(app);
    rec.say('1,047 vertices: the Northwind shop. Find one customer in it.');
    await beat(app, 1200);
    await app.search.click();
    await app.search.pressSequentially('alfreds', { delay: 90 });
    await beat(app, 900);
    rec.say('Enter chooses the hit, and centres the canvas on it.');
    await app.page.keyboard.press('Enter');
    await app.settled();
    await beat(app, 1400);
    rec.say('A double-click shows only the customer and its six orders.');
    await app.doubleClickOn('Alfreds Futterkiste');
    await beat(app, 1800);
    rec.say('Click an order to see its properties, with their types.');
    await app.clickOn('order 10643');
    await beat(app, 1800);
    rec.say('e expands it: the products, the employee and the shipper of this order.');
    await app.page.keyboard.press('e');
    await app.settled();
    await beat(app, 2200);
    rec.say('s shows the whole graph again…');
    await app.page.keyboard.press('s');
    await app.settled();
    await beat(app, 1600);
    rec.say('…and b steps back to where you were.');
    await app.page.keyboard.press('b');
    await app.settled();
    await beat(app, 2200);
    await s.clip(app, 'first-look', rec);
  },
};

/** Runs a query in the console that the page has open, and waits for its answer. */
export async function run(app, query) {
  const results = app.page.locator('#results');
  await app.page.locator('#query').fill(query);
  await app.page.keyboard.press('Control+Enter');
  await expect(results).toContainText(/results? in/);
}

/** Change a graph and watch it happen: TinkerPop's modern graph. */
const editAndWatch = {
  name: 'edit-and-watch',
  async run(s) {
    await resetModern();
    const app = await s.open('modern', { viewport: { width: 1280, height: 900 } });
    await app.page.locator('#history-toggle').click();
    await app.page.keyboard.press('n');
    await app.label().fill('person');
    await app.value('name').fill('ada');
    await app.value('age').fill('36');
    await s.snap(app, 'edit-new-vertex', { of: '#right', fit: true });
    await app.button('Create').click();
    await expect(app.title()).toHaveText('ada');
    await app.settled();
    await s.snap(app, 'edit-created');

    await app.dragEdge('ada', 'lop');
    await expect(app.title()).toHaveText('New edge');
    await app.value('weight').fill('0.6');
    await s.snap(app, 'edit-new-edge', { of: '#right', fit: true });
    await app.button('Create').click();
    await expect(app.title()).toHaveText('created');

    await app.choose('marko');
    await expect(app.title()).toHaveText('marko');
    await app.value('age').fill('30');
    await s.snap(app, 'edit-unsaved', { of: '#right', fit: true });
    await app.save();

    await run(app, "g.V().has('name', 'vadas').property('age', 28)");
    await run(app, "g.addV('person').property('name', 'grace').property('age', 41)");
    await app.page.waitForTimeout(1200);
    await app.settled();
    await s.snap(app, 'edit-console');
    await app.page.locator('#console-toggle').click();

    await app.choose('vadas');
    await expect(app.title()).toHaveText('vadas');
    await app.search.blur();
    await app.page.keyboard.press('Delete');
    await expect(app.dialog).toBeVisible();
    await s.snap(app, 'edit-delete', { of: '#dialog', pad: 12 });
    await app.dialog.getByRole('button', { name: 'Delete' }).click();
    await expect(app.page.locator('#history-list .entry.removed')).toHaveCount(1);
    await s.snap(app, 'edit-history', { of: '#history' });

    await app.page.locator('#history-list .entry.removed').click();
    await expect(app.panel).toContainText('Removed at');
    await s.snap(app, 'edit-removed', { of: '#right', fit: true });
    await app.button('Create it again…').click();
    await expect(app.title()).toHaveText('New vertex');
    await app.button('Create').click();
    await expect(app.title()).toHaveText('vadas', { timeout: 10_000 });
  },
};

/** The connect handle, as a clip: drag from a vertex to another. */
const connectClip = {
  name: 'edit-connect-clip',
  async run(s) {
    await resetModern();
    const app = await s.open('modern', { video: true });
    const rec = await s.record(app);
    rec.say('Select a vertex: josh.');
    await beat(app, 700);
    await glide(app, 'josh');
    await app.clickOn('josh');
    await beat(app, 900);
    rec.say('Drag the small circle next to it onto another vertex.');
    await app.page.locator('#handle').hover();
    await beat(app, 600);
    await app.page.mouse.down();
    const [x, y] = await app.spot('ripple');
    await app.page.mouse.move(x - 60, y - 40, { steps: 25 });
    await app.page.mouse.move(x, y, { steps: 10 });
    await beat(app, 300);
    await app.page.mouse.up();
    rec.say('The form guesses the label from similar edges: created.');
    await beat(app, 1500);
    rec.say('Type a weight, and click Create. The new edge glows green.');
    await app.value('weight').pressSequentially('0.4', { delay: 120 });
    await beat(app, 500);
    await app.button('Create').click();
    await beat(app, 2400);
    await s.clip(app, 'edit-connect', rec);
    await resetModern();
  },
};

/** An application writes, and the viewer shows it: changes come in while it watches. */
const liveClip = {
  name: 'watch-live-clip',
  async run(s) {
    await resetModern();
    const app = await s.open('modern', { video: true });
    await app.page.locator('#history-toggle').click();
    await app.settled();
    const rec = await s.record(app);
    await liveChanges(app, rec);
    await s.clip(app, 'watch-live', rec);
    await resetModern();
  },
};

export default [firstLook, firstLookClip, editAndWatch, connectClip, liveClip];
