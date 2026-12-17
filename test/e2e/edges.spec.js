import { TEAMS, expect, test } from '../support/e2e.js';

const edges = "g.E().hasLabel('mentors').map { it.get().outVertex().value('name') + ' -> ' + it.get().inVertex().value('name') }";

test('draw an edge, with properties', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.dragEdge('Cy', 'Ada');
  await expect(app.label(), 'the label that such edges have').toHaveValue('knows');
  await app.label().fill('mentors');
  await app.addProp('hours', '3', 'int');
  await app.addProp('paid', 'true', 'bool');
  await app.button('Create').click();
  await expect(app.title()).toHaveText('mentors');
  expect(await gremlin(edges)).toEqual(['Cy -> Ada']);
  expect(await gremlin("e = g.E().hasLabel('mentors').next(); e.properties().collect { it.key() + ' ' + it.value().getClass().getSimpleName() + ' ' + it.value() }.sort()")).toEqual(['hours Integer 3', 'paid Boolean true']);
});

test('click, click, and swap the direction', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.clickOn('Cy');
  await app.button('Connect').click();
  await app.clickOn('Ada');
  await app.button('Swap direction').click();
  await app.label().fill('mentors');
  await app.button('Create').click();
  await expect(app.title()).toHaveText('mentors');
  expect(await gremlin(edges)).toEqual(['Ada -> Cy']);
});

test('pick the other end with search', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.clickOn('Cy');
  await app.page.keyboard.press('c');
  await app.find('core');
  await app.hits.getByRole('option').first().waitFor();
  await app.page.keyboard.press('Enter');
  await app.label().fill('mentors');
  await app.page.keyboard.press('Enter');
  await expect(app.title()).toHaveText('mentors');
  expect(await gremlin(edges)).toEqual(['Cy -> Core']);
});

test('change, add and remove properties of an edge', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.choose('chess');
  await expect(app.title()).toHaveText('knows');
  await app.value('since').fill('2020');
  await app.button('Remove how').click();
  await app.addProp('weight', '0.5', 'double');
  await app.save();
  expect(await gremlin("g.V().has('name', 'Ada').outE('knows').valueMap()")).toEqual([{ since: 2020, weight: 0.5 }]);
  expect(await gremlin("g.V().has('name', 'Ben').outE('knows').valueMap()"), 'the other one is as it was').toEqual([{ since: 2021 }]);
});

test('deleting an edge leaves its ends', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.choose('chess');
  await app.button('Delete').click();
  await app.dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(app.toasts).toContainText('Deleted');
  expect(await gremlin('[g.V().count().next(), g.E().count().next()]')).toEqual([4, 3]);
});

test('an edge from a vertex to itself', async ({ app, main, gremlin }) => {
  await gremlin("a = g.addV('p').property('name', 'Ada').next(); g.V(a.id()).addE('likes').to(__.V(a.id())).iterate()");
  await app.open(main.address);
  await app.clickOn('Ada');
  await expect(app.panel).toContainText('likes →');
  await expect(app.panel).toContainText('← likes');
});
