import { TEAMS, expect, test } from '../support/e2e.js';

test('search by label, id, property name, property value, and on edges', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  const [id] = await gremlin("g.V().has('name', 'Cy').id()");
  await app.open(main.address);
  for (const [text, expected] of [['team', 'Core'], [String(id), 'Cy'], ['budget', 'Core'], ['12.5', 'Core'], ['CHESS', 'Ada –knows→ Ben'], ['member_of', 'Ben –member_of→ Core']]) {
    await app.find(text);
    await expect(app.hits, text).toContainText(expected);
  }
  await app.find('no such thing');
  await expect(app.hits).toContainText('Nothing matches');
  await app.choose('Cy');
  await expect(app.title()).toHaveText('Cy');
});

test('narrow to the neighbors, expand further, and go back', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.doubleClickOn('Cy');
  expect(await app.names()).toEqual(['Ben', 'Cy']);
  await app.doubleClickOn('Ben');
  expect(await app.names()).toEqual(['Ada', 'Ben', 'Core', 'Cy']);
  await app.page.locator('#canvas-note').getByRole('button', { name: 'Show all' }).click();
  await app.settled();
  await expect(app.page.locator('#canvas-note')).toBeHidden();
});

test('switch labels off and on', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.sidebar.getByLabel('team').first().uncheck();
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Cy']);
  await app.sidebar.getByLabel('Hide unconnected').check();
  await app.sidebar.getByLabel('knows').uncheck();
  await expect(app.page.locator('#canvas-empty')).toContainText('Everything is hidden');
  await app.page.locator('#canvas-empty').getByRole('button', { name: 'Show all' }).click();
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Core', 'Cy']);
});

test('what the application does shows up by itself', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await gremlin("g.addV('person').property('name', 'Eve').iterate(); g.V().has('name', 'Cy').property('age', 101).iterate(); g.V().has('name', 'Ben').drop().iterate()");
  await app.page.locator('#history-toggle').click();
  const activity = app.page.locator('#history-list');
  await expect(activity.locator('.added')).toHaveText(/Eve/);
  await expect(activity.locator('.changed')).toHaveText(/Cy.*age: 100 → 101/);
  await expect(activity.locator('.removed')).toHaveText(/Ben.*with 3 edges/);
  await expect(activity.locator('.entry')).toHaveCount(3); // the edges that went with Ben are not news
  await expect.poll(() => app.names()).toEqual(['Ada', 'Core', 'Cy', 'Eve']);
});

test('a graph larger than the limit: search and expand reach all of it', async ({ app, another, gremlin }) => {
  await gremlin("h = g.addV('hub').property('name', 'hub').next(); (1..60).each { i -> g.addV('leaf').property('name', 'leaf ' + i).as('l').V(h.id()).addE('to').to('l').property('n', i).iterate() }");
  const small = await another('-limit', '20');
  await app.open(small.address);
  await expect(app.page.locator('#canvas-note')).toContainText('only part of it is loaded');
  await app.choose('leaf 57');
  await expect(app.title()).toHaveText('leaf 57');
  await app.doubleClickOn('leaf 57');
  expect(await app.names()).toEqual(['hub', 'leaf 57']);
  await app.doubleClickOn('hub');
  expect(await app.names()).toHaveLength(61);
});

test('a read-only viewer offers no edits, and refuses them too', async ({ app, another, gremlin }) => {
  await gremlin(TEAMS);
  const locked = await another('-read-only');
  await app.open(locked.address);
  await app.clickOn('Ada');
  expect(await app.actions()).toEqual(['Focus', 'Hide', 'Copy as JSON']);
  await expect(app.value('name')).not.toBeEditable();
  await expect(app.page.locator('#import')).toBeHidden();
  await expect(app.page.locator('#console-toggle')).toBeHidden();
  await app.page.keyboard.press('`');
  await expect(app.page.locator('#console')).toBeHidden();
  await app.page.keyboard.press('Delete');
  await expect(app.dialog).toBeHidden();
  for (const path of ['vertex', 'edge', 'update', 'delete', 'import', 'console']) {
    expect((await fetch(`http://127.0.0.1:${locked.port}/api/${path}`, { method: 'POST', body: '{}' })).status, path).toBe(403);
  }
  expect(await gremlin('g.V().count()')).toEqual([4]);
});

test('without a database it says so', async ({ app, another, main }) => {
  expect(main).toBeTruthy();
  const lost = await another('-url', 'ws://127.0.0.1:1/gremlin');
  await app.page.goto(lost.address);
  await expect(app.page.locator('#banner')).toContainText('Cannot read the graph');
  await expect(app.page.locator('#busy')).toBeHidden();
});
