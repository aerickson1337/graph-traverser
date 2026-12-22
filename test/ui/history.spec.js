// The history at the bottom, and the console next to it.
import { readFile } from 'node:fs/promises';
import { edge, typed, vertex } from '../support/stub.js';
import { expect, people, star, ui } from '../support/ui.js';

const entries = (app) => app.page.locator('#history-list .entry');

const open = (app) => app.page.locator('#history-toggle').click();

ui('a change shows its old value, in the list and at the vertex', people(), async (app, { graph }) => {
  await open(app);
  graph.vertices[2] = vertex(3, 'person', { name: 'Cy', age: 5 });
  await expect(entries(app)).toHaveText(/Cy.*age added: 5/);
  graph.vertices[2].props = [{ key: 'name', value: typed('Cy') }, { key: 'age', value: typed('5') }];
  await expect(entries(app).first()).toHaveText(/age: 5 \(int\) → 5 \(string\)/);
  await entries(app).first().click();
  await expect(app.title()).toHaveText('Cy');
  await expect(app.panel.locator('.past li')).toHaveText([/age: 5 \(int\) → 5 \(string\)/, /age added: 5/]);
});

ui('what was removed can be looked at, and made again', people(), async (app, { graph }) => {
  await open(app);
  graph.vertices.splice(0, 1);
  graph.edges = graph.edges.filter((e) => e.out.v !== '1');
  await expect(entries(app)).toHaveText(/Ada.*removed, with 2 edges/);
  await entries(app).click();
  await expect(app.panel).toContainText('This is how it was last seen');
  await expect(app.value('salad')).toHaveValue('romaine');
  await expect(app.value('salad')).not.toBeEditable();
  await app.page.waitForTimeout(3300); // a refresh does not take it away
  await app.button('Create it again…').click();
  await app.button('Create').click();
  await expect(entries(app).first()).toHaveText(/Ada.*added.*you/);
  expect(graph.vertices.at(-1).props.find((p) => p.key === 'salad').value.v).toBe('romaine');
  await app.page.waitForTimeout(3300);
  await expect(entries(app), 'our own change is seen once').toHaveCount(2);
});

// The stand-in makes the vertex at once and answers late, so the watched graph shows it first.
ui('our own change is ours, also when the watched graph shows it before the answer', { ...people(), delay: (name) => (name === 'vertex' ? 1000 : 0) }, async (app) => {
  await open(app);
  await app.page.keyboard.press('n');
  await app.page.locator('#right [name=label]').fill('robot');
  await app.button('Create').click();
  await expect(entries(app)).toHaveText(/added.*you/);
  await app.page.waitForTimeout(3300);
  await expect(entries(app)).toHaveCount(1);
});

ui('escape leaves what was removed', people(), async (app, { graph }) => {
  await open(app);
  graph.edges.splice(0, 1);
  await entries(app).click();
  await expect(app.title()).toHaveText(/Ada –knows→ Ben/);
  await app.page.keyboard.press('Escape');
  await expect(app.button('New vertex')).toBeVisible();
});

ui('time that nobody looked is marked, and what is found after it is not given an exact time', people(), async (app, { graph }) => {
  await open(app);
  await app.page.locator('#auto').uncheck();
  graph.vertices.push(vertex(5, 'person', { name: 'Eve' }));
  await app.page.waitForTimeout(11_000);
  await app.page.locator('#refresh').click();
  await expect(app.page.locator('#timeline .gap')).toHaveAttribute('title', /: not watching\. /); // too narrow to say it on the strip
  await expect(entries(app)).toHaveText(/by \d\d:\d\d:\d\d.*Eve/);
});

ui('a click on the strip and the arrows go through the changes', people(), async (app, { graph }) => {
  graph.vertices.push(vertex(5, 'person', { name: 'Eve' }));
  const now = app.page.locator('#history-now');
  await expect(now).toContainText('Eve');
  graph.edges.push(edge(13, 5, 'knows', 3));
  await expect(now).toContainText('Eve –knows→ Cy');
  await app.page.getByRole('button', { name: 'Older change' }).click();
  await app.page.getByRole('button', { name: 'Older change' }).click();
  await expect(app.title()).toHaveText('Eve');
  await app.page.getByRole('button', { name: 'Newer change' }).click();
  await expect(app.title()).toHaveText('knows');
  await app.page.keyboard.press('Escape');
  await app.page.locator('#timeline .tick').last().click();
  await expect(app.panel.locator('h2')).toHaveText(/knows|Eve/);
});

ui('only what is selected, saving and clearing', people(), async (app, { graph }) => {
  await open(app);
  graph.vertices[1] = vertex(2, 'person', { name: 'Ben', age: 9 });
  graph.vertices[2] = vertex(3, 'person', { name: 'Cy', age: 5 });
  await expect(entries(app)).toHaveCount(2);
  await app.settled(); // the changes are marked on the canvas: click once that is done
  // A click while a mark is still being drawn can miss; it is the selection that this test is about.
  await expect(async () => {
    await app.clickOn('Cy');
    await expect(app.title()).toHaveText('Cy', { timeout: 1000 });
  }).toPass({ timeout: 10_000 });
  await app.page.getByLabel('Only what is selected').check();
  await expect(entries(app)).toHaveText(/Cy/);
  const saving = app.page.waitForEvent('download');
  await app.page.getByRole('button', { name: 'Save as file' }).click();
  const file = JSON.parse(await readFile(await (await saving).path(), 'utf8'));
  expect(file.changes.map((c) => [c.what, c.name, c.byYou])).toEqual([['changed', 'Ben', false], ['changed', 'Cy', false]]);
  expect(file.changes[1].after.props.at(-1)).toEqual({ key: 'age', value: { t: 'int', v: '5' } });
  await app.page.locator('#history').getByRole('button', { name: 'Clear' }).click();
  await expect(entries(app)).toHaveCount(0);
  await expect(app.panel.locator('.past')).toHaveCount(0);
});

ui('the console opens the bottom panel and closes it again, unless it was open', people(), async (app) => {
  const seen = async () => [await app.page.locator('#console').isVisible(), await app.page.locator('#history-list').isVisible()];
  const button = app.page.locator('#console-toggle');
  expect(await seen(), 'closed on a window this small').toEqual([false, false]);
  await app.page.keyboard.press('`');
  expect(await seen()).toEqual([true, true]);
  await expect(app.page.locator('#query')).toBeFocused();
  await button.click();
  expect(await seen()).toEqual([false, false]);
  await open(app);
  expect(await seen()).toEqual([false, true]);
  await button.click();
  await button.click();
  expect(await seen()).toEqual([false, true]);
  await app.page.reload();
  await app.settled();
  expect(await seen(), 'remembered').toEqual([false, true]);
});

ui('the bottom panel can be made higher, but not to cover the graph', people(), async (app) => {
  await open(app);
  const height = async (id) => (await app.page.locator(id).boundingBox()).height;
  const before = await height('#dock');
  const bar = await app.page.locator('#dock-split').boundingBox();
  const drag = async (by) => {
    await app.page.locator('#dock-split').hover();
    await app.page.mouse.down();
    await app.page.mouse.move(bar.x + bar.width / 2, bar.y + by, { steps: 4 });
    await app.page.mouse.up();
  };
  await drag(-60);
  expect(await height('#dock')).toBeGreaterThan(before + 40);
  await drag(-700);
  expect(await height('#canvas')).toBeGreaterThan(150);
});

ui('opening the bottom panel keeps the graph in view', star(40), async (app) => {
  await open(app);
  await app.settled();
  const box = await app.page.locator('#canvas').boundingBox();
  const out = (await app.nodes()).filter((n) => n.y < 0 || n.y > box.height);
  expect(out).toEqual([]);
});

ui('opening the bottom panel leaves no vertex behind the buttons', people(), async (app) => {
  const canvas = app.page.locator('#canvas');
  await open(app);
  const { height } = await canvas.boundingBox();
  await open(app); // closes it again
  await expect.poll(async () => (await canvas.boundingBox()).height).toBeGreaterThan(height + 100);
  // Just as high as the canvas will be: all would still be on it, but the first behind a button.
  await app.page.evaluate((h) => {
    const { cy } = document.querySelector('#canvas')._cyreg;
    cy.nodes().positions((n, i) => ({ x: (i % 2) * 60, y: -h / 2 + (i * h) / 3 }));
    cy.viewport({ zoom: 1, pan: { x: cy.width() / 2, y: cy.height() / 2 } });
  }, height - 40);
  await open(app);
  await app.settled();
  expect((await app.nodes()).filter((n) => n.y < 45 || n.y > height)).toEqual([]);
});

ui('in a narrow window the history is as wide as the graph', people(), async (app) => {
  await app.page.setViewportSize({ width: 800, height: 900 });
  const width = async (what) => (await app.page.locator(what).boundingBox()).width;
  expect(await width('#history')).toBeCloseTo(await width('#center'), 0);
  await app.page.locator('#history-toggle').click();
  await expect(app.page.locator('#console')).toBeVisible();
  expect((await app.page.locator('#canvas').boundingBox()).height).toBeGreaterThan(200);
  for (const what of ['#history', '#console']) expect(await width(what), what).toBeCloseTo(await width('#center'), 0);
});
