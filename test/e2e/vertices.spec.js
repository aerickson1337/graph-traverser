import { TEAMS, expect, test } from '../support/e2e.js';

test('the first vertex, with a property of every common type', async ({ app, main, gremlin }) => {
  await app.open(main.address, { empty: true });
  await app.button('New vertex').click();
  await app.label().fill('device');
  for (const [key, value, type] of [['name', 'Pump 7', 'string'], ['count', '42', 'int'], ['serial', '9007199254740993', 'long'], ['ratio', '0.1', 'double'],
    ['price', '19.90', 'bigdecimal'], ['active', 'false', 'bool'], ['seen', '2026-01-31T09:30:00Z', 'date'], ['tags', '["a", "b"]', 'list'], ['ref', '1b4e28ba-2fa1-11d2-883f-0016d3cca427', 'uuid']]) {
    await app.addProp(key, value, type);
  }
  await app.button('Create').click();
  await expect(app.title()).toHaveText('Pump 7');
  expect(await gremlin("v = g.V().next(); v.properties().collect { it.key() + ' ' + it.value().getClass().getSimpleName() + ' ' + (it.value() instanceof Date ? it.value().getTime() : it.value()) }.sort()")).toEqual([
    'active Boolean false', 'count Integer 42', 'name String Pump 7', 'price BigDecimal 19.90', 'ratio Double 0.1', 'ref UUID 1b4e28ba-2fa1-11d2-883f-0016d3cca427',
    'seen Date 1769851800000', 'serial Long 9007199254740993', 'tags ArrayList [a, b]']);
  expect(await gremlin('g.V().label()')).toEqual(['device']);
  await app.settled();
  expect(await app.names()).toEqual(['Pump 7']);
});

test('a double click on the canvas adds a vertex there, with the properties others have', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  const box = await app.page.locator('#canvas').boundingBox();
  await app.page.mouse.dblclick(box.x + 40, box.y + box.height - 120);
  await expect(app.label()).toHaveValue('person');
  await app.value('name').fill('Dee');
  await app.button('Create').click();
  await expect(app.title()).toHaveText('Dee');
  const [x, y] = await app.spot('Dee');
  expect(Math.hypot(x - box.x - 40, y - box.y - box.height + 120)).toBeLessThan(5);
  expect(await gremlin("g.V().has('name', 'Dee').properties().key()"), 'suggestions that were left alone are not written').toEqual(['name']);
});

test('a vertex with an id of your own', async ({ app, main, gremlin }) => {
  // Servers differ in the kind of ids they take.
  const [uuids] = await gremlin("x = g.addV('x').next().id(); g.V(x).drop().iterate(); x instanceof UUID");
  const [id, type] = uuids ? ['1b4e28ba-2fa1-11d2-883f-0016d3cca427', 'uuid'] : ['777', 'long'];
  await app.open(main.address, { empty: true });
  await app.button('New vertex').click();
  await app.label().fill('thing');
  await app.panel.getByText('Choose the id yourself').click();
  await app.panel.getByLabel('Id', { exact: true }).fill(id);
  await app.panel.getByLabel('Id type').selectOption(type);
  await app.button('Create').click();
  await expect(app.panel.locator('.id code')).toHaveText(id);
  expect((await gremlin('g.V().id()')).map(String)).toEqual([id]);
});

test('a form without a label, or with a value that does not fit its type, is not sent', async ({ app, main, gremlin }) => {
  await app.open(main.address, { empty: true });
  await app.button('New vertex').click();
  await app.button('Create').click();
  await expect(app.toasts).toContainText('Give it a label first');
  await app.label().fill('thing');
  await app.addProp('n', 'twelve', 'int');
  await app.button('Create').click();
  await expect(app.panel.locator('.error')).toHaveText('Whole numbers only');
  expect(await gremlin('g.V().count()')).toEqual([0]);
  await app.value('n').fill('12');
  await app.button('Create').click();
  await expect(app.panel.locator('.id')).toBeVisible();
  expect(await gremlin("g.V().values('n')")).toEqual([12]);
});

test('change, add and remove properties in one save', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.clickOn('Ada');
  await app.value('name').fill('Ada Moss');
  await app.addProp('email', 'ada@example.com');
  await app.button('Remove age').click();
  // What the application writes to other properties meanwhile must survive.
  await gremlin("g.V().has('name', 'Ada').property('joined', new Date(0L)).iterate()");
  await app.save();
  expect(await gremlin("g.V().has('name', 'Ada Moss').properties().order().by(key).map { it.get().key() + '=' + (it.get().value() instanceof Date ? it.get().value().getTime() : it.get().value()) }"))
    .toEqual(['email=ada@example.com', 'joined=0', 'name=Ada Moss']);
  await expect(app.title()).toHaveText('Ada Moss');
  expect(await app.names()).toEqual(['Ada Moss', 'Ben', 'Core', 'Cy']);
});

test('discard puts the old values back', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.clickOn('Ada');
  await app.value('name').fill('Nobody');
  await app.button('Discard').click();
  await expect(app.value('name')).toHaveValue('Ada');
  expect(await gremlin("g.V().has('name', 'Ada').count()")).toEqual([1]);
});

test('a change of type is written even if the text stays the same', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.clickOn('Ada');
  await app.type('age').selectOption('long');
  await app.save();
  expect(await gremlin("g.V().has('name', 'Ada').values('age').next().getClass().getSimpleName()")).toEqual(['Long']);
});

test('saving over somebody else’s change asks first', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.clickOn('Ada');
  await app.value('age').fill('42');
  await gremlin("g.V().has('name', 'Ada').property('age', 50).iterate()");
  await app.button('Save').click();
  await expect(app.dialog).toContainText('age is now 50');
  await app.dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(await gremlin("g.V().has('name', 'Ada').values('age')")).toEqual([50]);
  await app.button('Save').click();
  await app.dialog.getByRole('button', { name: 'Overwrite' }).click();
  await expect(app.button('Save')).toHaveCount(0);
  expect(await gremlin("g.V().has('name', 'Ada').values('age')")).toEqual([42]);
});

test('several values under one name, and notes on them, survive an edit of one', async ({ app, main, gremlin }) => {
  await gremlin("g.addV('p').property('name', 'Ada').property(list, 'mail', 'a@x', 'kind', 'home').property(list, 'mail', 'b@x').iterate()");
  await app.open(main.address);
  await app.clickOn('Ada');
  const boxes = app.value('mail');
  await expect(boxes).toHaveCount(2);
  const second = (await boxes.nth(0).inputValue()) === 'b@x' ? 0 : 1;
  await boxes.nth(second).fill('c@x');
  await app.save();
  expect(await gremlin("g.V().properties('mail').map { it.get().value() + ' ' + it.get().properties().collect { m -> m.value() } }.toList().sort()")).toEqual(['a@x [home]', 'c@x []']);
});

test('duplicate makes a copy without the edges', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.clickOn('Ada');
  await app.button('Duplicate').click();
  await app.value('name').fill('Ada 2');
  await app.button('Create').click();
  await expect(app.title()).toHaveText('Ada 2');
  expect(await gremlin("g.V().has('name', 'Ada 2').project('age', 'joined', 'edges').by('age').by('joined').by(__.bothE().count())"))
    .toEqual([{ age: 41, joined: '2023-11-14T22:13:20.000Z', edges: 0 }]);
});

test('delete says how many edges go too, and can be cancelled', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.clickOn('Ben');
  await app.page.keyboard.press('Delete');
  await expect(app.dialog).toContainText('3 edges attached to it will go too');
  await app.dialog.getByRole('button', { name: 'Cancel' }).click();
  expect(await gremlin('g.V().count()')).toEqual([4]);
  await app.button('Delete').click();
  await app.dialog.getByRole('button', { name: 'Delete' }).click();
  await expect(app.toasts).toContainText('Deleted');
  expect(await gremlin("g.V().values('name').order()")).toEqual(['Ada', 'Core', 'Cy']);
  expect(await gremlin('g.E().label()')).toEqual(['member_of']);
  expect(await app.names()).toEqual(['Ada', 'Core', 'Cy']);
});
