import { TEAMS, expect, test } from '../support/e2e.js';

const table = (app) => ({
  which: (label) => app.page.locator('#view-table .table-labels button', { hasText: label }).click(),
  filter: app.page.locator('#table-filter'),
  row: (text) => app.page.locator('#view-table tbody tr', { hasText: text }),
  sort: (key) => app.page.locator('#view-table th').getByRole('button', { name: key }).click(),
  column: async (key) => {
    const heads = await app.page.locator('#view-table th').allInnerTexts();
    const n = heads.findIndex((x) => x.startsWith(key)) + 1;
    return app.page.locator(`#view-table tbody td:nth-child(${n})`).allInnerTexts();
  },
});

test('the table lists, sorts by value, filters and edits', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.view('table');
  const t = table(app);
  await t.sort('age');
  expect(await t.column('age'), 'as numbers, not as text').toEqual(['9', '41', '100']);
  await t.sort('age');
  expect(await t.column('name')).toEqual(['Cy', 'Ada', 'Ben']);
  await t.filter.fill('ada');
  await expect(app.page.locator('#view-table tbody tr')).toHaveCount(1);
  await t.row('Ada').click();
  await app.value('age').fill('43');
  await app.save();
  expect(await t.column('age')).toEqual(['43']);
  expect(await gremlin("g.V().has('name', 'Ada').values('age')")).toEqual([43]);
});

test('edges in the table, and from there to the graph', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.view('table');
  const t = table(app);
  await t.which('knows');
  expect((await t.column('from')).map((x) => x.split(' → ')[0]).sort()).toEqual(['Ada', 'Ben']);
  await t.row('chess club').click();
  await app.button('View in graph').click();
  await app.settled();
  expect(await app.names()).toEqual(['Ada', 'Ben']);
});

test('the schema counts everything, and points out mixed types', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await gremlin("g.V().has('name', 'Cy').property('age', 'old').iterate()");
  await app.open(main.address);
  await app.view('schema');
  const pane = app.page.locator('#schema-pane');
  await expect(pane).toContainText('2 vertex labels');
  await expect(pane.locator('.connections tr', { hasText: 'member_of' })).toContainText(/person.*team.*2/);
  const person = pane.getByRole('button', { name: /^person / });
  await expect(person.locator('.warn'), 'the list points out a label with mixed types').toBeVisible();
  await person.click();
  await expect(pane.locator('tr', { hasText: 'mixed types' })).toContainText(/age.*int \(2\), string \(1\)/);
  await expect(pane.locator('tr', { hasText: 'joined' })).toContainText('on 1 of 3');
  await pane.getByRole('button', { name: 'All labels' }).click();
  await pane.getByRole('button', { name: /^team / }).click();
  await pane.getByRole('button', { name: 'Open in table' }).click();
  await expect(app.page.locator('#view-table tbody tr')).toHaveCount(1);
});

test('the console runs queries, shows errors, and what it changes shows up', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.page.keyboard.press('`');
  const box = app.page.locator('#console');
  const run = async (q) => { await box.locator('textarea').fill(q); await app.page.keyboard.press('Control+Enter'); };
  await run("g.V().hasLabel('person').values('name').order()");
  await expect(box.locator('#results')).toContainText(/Ada[\s\S]*Ben[\s\S]*Cy/);
  await run('g.V().nope()');
  await expect(box.locator('#results')).toContainText('nope');
  await run("g.addV('person').property('name', 'Zed')");
  await expect.poll(() => app.names()).toContain('Zed');
});
