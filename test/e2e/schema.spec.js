import { readFile, writeFile } from 'node:fs/promises';
import { TEAMS, expect, test } from '../support/e2e.js';

test('export a schema, and fill an empty graph from the file', async ({ app, main, gremlin }, info) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.view('schema');
  const download = app.page.waitForEvent('download');
  await app.page.getByRole('button', { name: 'Export schema' }).click();
  const path = info.outputPath('schema.json');
  const text = await readFile(await (await download).path(), 'utf8');
  await writeFile(path, text);
  expect(text, 'a schema holds no values').not.toContain('Ada');

  await gremlin('g.V().drop().iterate()');
  await expect(app.page.locator('#view-schema')).toContainText('The graph is empty');
  await app.page.getByRole('button', { name: 'Generate test data…' }).click();
  await app.dialog.getByLabel('Schema file').setInputFiles(path);
  await expect(app.dialog).toContainText('2 vertex labels and 2 edge labels');
  await app.dialog.getByLabel('Vertices').fill('40');
  await expect(app.dialog).toContainText('about 40 edges');
  await app.dialog.getByRole('button', { name: 'Generate' }).click();
  await expect(app.toasts).toContainText('Added 40 vertices and 40 edges');
  expect(await gremlin("g.V().groupCount().by(label).next().collect { k, n -> k + ' ' + n }.sort()")).toEqual(['person 30', 'team 10']);
  expect(await gremlin("g.E().map { it.get().outVertex().label() + ' ' + it.get().label() + ' ' + it.get().inVertex().label() }.dedup().order()")).toEqual(['person knows person', 'person member_of team']);
  expect(await gremlin("g.V().hasLabel('person').values('age').map { it.get().getClass().getSimpleName() }.dedup()")).toEqual(['Integer']);
  await app.view('graph');
  await app.settled();
  expect(await app.nodes()).toHaveLength(40);
  await expect(app.page.locator('#view-schema')).toBeHidden();
});

test('add test data next to what is there, and take it away again', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.view('schema');
  await app.page.getByRole('button', { name: 'Generate test data…' }).click();
  await expect(app.dialog.getByLabel('Vertices')).toHaveValue('50');
  await app.dialog.getByLabel('Vertices').fill('12');
  await app.dialog.getByRole('button', { name: 'Generate' }).click();
  await expect(app.toasts).toContainText('Added 12 vertices');
  expect(await gremlin("[g.V().count().next(), g.V().has('testData', true).count().next()]")).toEqual([16, 12]);
  expect(await gremlin("g.E().hasNot('testData').count()"), 'none of the old edges were touched').toEqual([4]);
  await gremlin("g.V().has('testData', true).drop().iterate()");
  expect(await gremlin('[g.V().count().next(), g.E().count().next()]')).toEqual([4, 4]);
});

test('a schema can be dropped on the dialog, or pasted into it', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  const schema = await app.page.evaluate(() => fetch('api/export/schema').then((r) => r.text()));
  await app.view('schema');
  await app.page.getByRole('button', { name: 'Generate test data…' }).click();
  await app.dialog.getByLabel('Schema', { exact: true }).selectOption('file');
  await expect(app.dialog.getByRole('button', { name: 'Generate' })).toBeDisabled();
  // A file dragged from the desktop, dropped anywhere on the dialog.
  await app.dialog.locator('h2').evaluate((el, text) => {
    const data = new DataTransfer();
    data.items.add(new File([text], 'mine.json', { type: 'application/json' }));
    el.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: data }));
    el.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: data }));
  }, schema);
  await expect(app.dialog.getByRole('status')).toContainText('2 vertex labels and 2 edge labels');
  await expect(app.dialog.locator('.drop')).toHaveAttribute('data-from', 'mine.json');
  await app.dialog.getByLabel('Schema', { exact: true }).selectOption('own');
  await app.dialog.getByLabel('Drop or paste a schema').evaluate((el, text) => {
    const data = new DataTransfer();
    data.setData('text/plain', text.replaceAll('"knows"', '"likes"'));
    el.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }));
  }, schema);
  await expect(app.dialog.locator('.drop')).toHaveAttribute('data-from', 'pasted');
  await expect(app.dialog.getByRole('button', { name: 'Generate' })).toBeEnabled();
  await app.dialog.getByLabel('Vertices').fill('8');
  await app.dialog.getByRole('button', { name: 'Generate' }).click();
  await expect(app.toasts).toContainText('Added 8 vertices');
  expect(await gremlin("g.E().has('testData', true).label().dedup().order()"), 'the pasted schema was used').toContain('likes');
});

test('a schema file with a mistake says what it is', async ({ app, main, gremlin }, info) => {
  await gremlin('g.V().count()');
  await app.open(main.address, { empty: true });
  await app.view('schema');
  await app.page.getByRole('button', { name: 'Generate test data…' }).click();
  const path = info.outputPath('schema.json');
  await writeFile(path, JSON.stringify({ format: 'graph-traverser/schema', version: 1, vertices: [{ label: 'a', props: [{ key: 'k', types: { text: 1 } }] }] }));
  await app.dialog.getByLabel('Schema file').setInputFiles(path);
  await expect(app.dialog.getByRole('status')).toContainText('a.k: "text" is not a type');
  await expect(app.dialog.getByRole('button', { name: 'Generate' })).toBeDisabled();
});

test('the map can be made wider and fitted', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.view('schema');
  const map = app.page.locator('#schema-map');
  await expect(map.getByRole('button', { name: 'Fit' })).toBeVisible();
  const before = (await map.boundingBox()).width;
  await app.page.locator('#schema-split').focus();
  await app.page.keyboard.press('ArrowRight');
  expect((await map.boundingBox()).width).toBeGreaterThan(before + 10);
});
