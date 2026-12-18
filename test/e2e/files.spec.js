import { readFile, writeFile } from 'node:fs/promises';
import { TEAMS, expect, test } from '../support/e2e.js';

async function exported(app) {
  const download = app.page.waitForEvent('download');
  await app.page.locator('#export').click();
  await app.dialog.getByRole('button', { name: 'Export' }).click();
  return (await download).path();
}

async function imported(app, path, { replace = false, fresh = false } = {}) {
  await app.page.locator('#import').click();
  await app.dialog.locator('input[type=file]').setInputFiles(path);
  if (replace) await app.dialog.getByLabel('Delete the current graph first').check();
  if (fresh) await app.dialog.getByLabel('Give everything new ids').check();
  await app.dialog.getByRole('button', { name: 'Import' }).click();
}

/** A file as plain data in a fixed order. Property ids are left out, since the database hands out new ones. */
const normal = async (path) => (await readFile(path, 'utf8')).trim().split('\n').map((line) => {
  const v = JSON.parse(line);
  for (const list of Object.values(v.properties ?? {})) { for (const p of list) delete p.id; list.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))); }
  for (const dir of ['outE', 'inE']) for (const list of Object.values(v[dir] ?? {})) list.sort((a, b) => JSON.stringify(a.id).localeCompare(JSON.stringify(b.id)));
  return v;
}).sort((a, b) => JSON.stringify(a.id).localeCompare(JSON.stringify(b.id)));

const VARIED = `${TEAMS}
  g.V().has('name', 'Core').property('n', 5L).property('f', 1.5f).property('big', 12345678901234567890G).property('dec', 1.10G as BigDecimal)
    .property('u', UUID.fromString('1b4e28ba-2fa1-11d2-883f-0016d3cca427')).property('l', [1, 'two', 3.0d]).property('s', [1, 2] as Set).property('m', [a: 1, b: [2L]])
    .property(list, 'tag', 'x', 'by', 'ada').property(list, 'tag', 'y').property('text', 'línea\\n"quoted" 日本').iterate()`;

test('an export brings everything back, with ids, types and notes', async ({ app, main, gremlin }, info) => {
  await gremlin(VARIED);
  await app.open(main.address);
  const before = await exported(app);
  const copy = info.outputPath('graph.json');
  await writeFile(copy, await readFile(before));
  await gremlin('g.V().drop().iterate()');
  await expect(app.page.locator('#canvas-empty')).toBeVisible();
  await imported(app, copy);
  await expect(app.toasts).toContainText('Imported 4 vertices and 4 edges');
  await app.settled();
  expect(await app.names()).toEqual(['Ada', 'Ben', 'Core', 'Cy']);
  expect(await normal(await exported(app))).toEqual(await normal(copy));
});

test('an import whose ids are taken changes nothing, and works with new ids', async ({ app, main, gremlin }, info) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  const copy = info.outputPath('graph.json');
  await writeFile(copy, await readFile(await exported(app)));
  await imported(app, copy);
  await expect(app.toasts).toContainText('already in use');
  expect(await gremlin('[g.V().count().next(), g.E().count().next()]')).toEqual([4, 4]);
  await imported(app, copy, { fresh: true });
  await expect(app.toasts).toContainText('Imported 4 vertices');
  expect(await gremlin('[g.V().count().next(), g.E().count().next()]')).toEqual([8, 8]);
  expect(await gremlin("g.V().has('name', 'Ada').out('knows').values('name')")).toEqual(['Ben', 'Ben']);
});

test('an import can replace the graph', async ({ app, main, gremlin }, info) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  const copy = info.outputPath('graph.json');
  await writeFile(copy, await readFile(await exported(app)));
  await gremlin("g.V().has('name', 'Ada').drop().iterate(); g.addV('intruder').iterate()");
  await imported(app, copy, { replace: true });
  await expect(app.toasts).toContainText('Imported 4 vertices and 4 edges');
  expect(await gremlin('g.V().label().dedup().order()')).toEqual(['person', 'team']);
});

for (const [what, text, problem] of [
  ['that is not GraphSON', 'name,age\nAda,41\n', /not valid GraphSON/],
  ['that is cut off', '{"id":{"@type":"g:Int64","@value":1},"label":"a"}\n{"id":{"@type":"g:Int6', /not valid GraphSON/],
  ['with an edge to nowhere', '{"id":{"@type":"g:Int64","@value":1},"label":"a","outE":{"x":[{"id":{"@type":"g:Int64","@value":2},"inV":{"@type":"g:Int64","@value":9}}]}}', /not in the file/],
  ['that is empty', '', /no vertices/],
]) {
  test(`a file ${what} is refused, and the graph is left alone`, async ({ app, main, gremlin }, info) => {
    await gremlin(TEAMS);
    await app.open(main.address);
    const path = info.outputPath('bad.json');
    await writeFile(path, text);
    await imported(app, path, { replace: true });
    await expect(app.toasts).toContainText(problem);
    expect(await gremlin('[g.V().count().next(), g.E().count().next()]')).toEqual([4, 4]);
  });
}
