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
  await app.clickOn('Ben');
  await app.page.keyboard.press('e');
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Core', 'Cy']);
  await app.page.locator('#show-all').click();
  await app.settled();
  await expect(app.page.locator('#show-all'), 'all is shown').toBeDisabled();
  await expect(app.page.locator('#back'), 'and Back returns to the part').toBeEnabled();
  await app.page.locator('#back').click();
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Core', 'Cy']);
  await expect(app.page.locator('#canvas-note')).toContainText('Showing 4 of 4');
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

test('search in one property, show all that match, and save the search', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.find('age:>40');
  await expect(app.hits.getByRole('option')).toHaveText([/Cy|Ada/, /Cy|Ada/]);
  await app.hits.getByRole('button', { name: 'Save this search' }).click();
  await expect(app.sidebar.locator('.saved')).toHaveText(/age:>40\s*2/);
  await app.find('label:person age:<40');
  await app.page.keyboard.press('Shift+Enter');
  await app.settled();
  expect(await app.names()).toEqual(['Ben']);
  await app.page.reload();
  await app.settled();
  await app.sidebar.getByRole('button', { name: 'age:>40', exact: true }).click();
  await app.settled();
  expect(await app.names()).toEqual(['Ada', 'Cy']);
  await app.sidebar.getByRole('button', { name: 'Forget age:>40' }).click();
  await expect(app.sidebar.locator('.saved')).toHaveCount(0);
});

test('a search in one property reaches what is not loaded', async ({ app, another, gremlin }) => {
  await gremlin("(1..60).each { i -> g.addV('leaf').property('name', 'leaf ' + i).property('n', i).iterate() }");
  const small = await another('-limit', '20');
  await app.open(small.address);
  await app.find('n:>57');
  await expect(app.hits.getByRole('option')).toHaveCount(3);
  await app.page.keyboard.press('Shift+Enter');
  await expect.poll(() => app.names()).toEqual(['leaf 58', 'leaf 59', 'leaf 60']);
});

test('mixed types are pointed out, and lead to the odd ones', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await gremlin("g.V().has('name', 'Cy').property('age', 'old').iterate()");
  await app.open(main.address);
  await app.sidebar.getByRole('button', { name: /person\.age.*int on 2, string on 1/ }).click();
  await expect(app.title()).toHaveText('Cy');
});

test('e expands what is shown, and the buttons say when there is nothing to do', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  const expand = app.page.locator('#expand');
  await expect(expand).toBeDisabled();
  await app.doubleClickOn('Cy');
  await app.clickOn('Ben');
  await expect(expand).toBeEnabled();
  await app.page.keyboard.press('e');
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Core', 'Cy']);
});

test('a read-only viewer offers no edits, and refuses them too', async ({ app, another, gremlin }) => {
  await gremlin(TEAMS);
  const locked = await another('-read-only');
  await app.open(locked.address);
  await expect(app.page.locator('.help')).toContainText('Search');
  await expect(app.page.locator('.help')).not.toContainText(/console|New vertex/);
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

test('with -frame-ancestors, a page of the same origin may show the viewer in a frame', async ({ app, another, gremlin }) => {
  await gremlin(TEAMS);
  const framed = await another('-frame-ancestors', "'self'");
  await app.open(framed.address);
  await app.page.evaluate(() => new Promise((loaded) => {
    const f = Object.assign(document.createElement('iframe'), { id: 'framed', src: location.href, onload: loaded });
    f.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:99;background:white';
    document.body.append(f);
  }));
  const frame = app.page.frameLocator('#framed');
  await expect(frame.locator('#left')).toContainText('person');
  await frame.getByRole('button', { name: 'Table' }).click();
  await expect(frame.locator('#view-table')).toContainText('Ada');
});
