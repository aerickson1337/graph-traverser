// What someone does while something still loads. Whatever is newer counts, and nothing stays behind
// that no step explains: the link of the page still shows the same elsewhere.
import { describe, expect, test } from 'vitest';
import { show } from '../../web/src/lib/value.ts';
import { vertex, type Stub } from '../support/stub.js';
import { check, e, errors, failing, hold, large, open, people, serve, v, type Page } from './pages.ts';

const teams = (): Stub => ({ ...people(), info: { views: [
  { name: 'Teams', start: ['t'], gives: (g) => g.vertices.filter((x) => x.label === 'team').map((x) => x.id) }, { name: 'Dee', start: ['d'], gives: () => [vertex(6, '').id] }, { name: 'Whole graph', whole: true }] } });

const on = (page: Page) => page.shown().vertices.map((x) => show(x.id)).sort();
const soon = () => new Promise((r) => { setTimeout(r, 5); });

/** Does one thing, and another while the first waits for the server. */
async function meanwhile(name: string, first: () => unknown, second: () => unknown) {
  const go = hold(name);
  const one = Promise.resolve(first()).catch(() => undefined);
  await soon();
  const two = Promise.resolve(second()).catch(() => undefined);
  await soon();
  go();
  await Promise.all([one, two]);
  await soon();
}

const CASES: { name: string; graph?: () => Stub; start?: (p: Page) => unknown; waits?: string; first: (p: Page) => unknown; second: (p: Page) => unknown; shows: string[]; back?: string[] }[] = [
  { name: 'Back during Focus', first: (p) => p.focus(v(4)), second: (p) => p.goBack(), shows: ['4', '5'] },
  { name: 'Reset during Focus', first: (p) => p.focus(v(4)), second: (p) => { p.reset(); }, shows: ['4', '5'] },
  { name: 'another view during Focus', first: (p) => p.focus(v(4)), second: (p) => p.openNamed('Dee', false), shows: ['6'] },
  { name: 'another view during Expand', first: (p) => p.widen(v(4)), second: (p) => p.openNamed('Dee', false), shows: ['6'] },
  { name: 'Focus during Focus, and Back to the first', first: (p) => p.focus(v(4)), second: (p) => p.focus(v(5)), shows: ['3', '5'], back: ['1', '4'] },
  { name: 'Focus during Expand', first: (p) => p.widen(v(4)), second: (p) => p.focus(v(5)), shows: ['3', '5'], back: ['4', '5'] },
  { name: 'Expand during Expand, and Back', first: (p) => p.widen(v(4)), second: (p) => p.widen(v(5)), shows: ['1', '3', '4', '5'], back: ['3', '4', '5'] },
  { name: 'a new vertex during Expand, and Back', first: (p) => p.widen(v(4)), second: async (p) => p.putVertex(await p.make('team')), shows: ['1', '4', '5', '9'], back: ['4', '5', '9'] },
  { name: 'Hide during Expand', first: (p) => p.widen(v(4)), second: (p) => { p.hide([v(5)]); }, shows: ['1', '4'], back: ['4'] },
  { name: 'Hide while Back loads what Reset took', start: async (p) => { await p.widen(v(4)); p.reset(); }, first: (p) => p.goBack(), second: (p) => { p.hide([v(5)]); }, shows: ['4'], back: ['4', '5'] },
  { name: 'Back twice, of which the first loads', start: async (p) => { await p.widen(v(4)); p.reset(); }, first: (p) => p.goBack(), second: (p) => p.goBack(), shows: ['1', '4', '5'] },
  { name: 'Focus while a search looks', graph: large, waits: 'search', first: (p) => p.showFound('label:team'), second: (p) => p.focus(v(1)), shows: ['1', '2', '4'] },
  { name: 'Reset while a search loads', graph: large, first: (p) => p.showFound('label:team'), second: (p) => { p.reset(); }, shows: ['1', '2'] },
  { name: 'another hit while one loads', graph: large, first: (p) => p.choose(p.toVertex(vertex(5, 'team'))), second: (p) => p.choose(p.toVertex(vertex(6, 'person'))), shows: ['1', '2', '5', '6'] },
];
test.each(CASES)('$name', async ({ graph = teams, start, waits = 'subgraph', first, second, shows, back }) => {
  serve(graph());
  const page = await open();
  await start?.(page);
  await meanwhile(waits, () => first(page), () => second(page));
  const simple = (ids: string[]) => ids.map((id) => (id.length > 1 ? '9' : id));
  expect(simple(on(page))).toEqual(shows);
  expect(errors()).toEqual([]);
  await check(page);
  if (!back) return;
  serve(graph());
  const again = await open();
  await start?.(again);
  await meanwhile(waits, () => first(again), () => second(again));
  await again.goBack();
  expect(simple(on(again)), 'after Back').toEqual(back);
  await check(again);
});

test.each([{ name: 'whole', graph: people }, { name: 'large', graph: large }])('Focus and Back draw the canvas once each: $name', async ({ graph }) => {
  serve(graph());
  const page = await open();
  let layouts = 0;
  page.on('visible', (how) => { if (how?.refit) layouts++; });
  await page.focus(v(1));
  expect(layouts, 'Focus on a vertex').toBe(1);
  await page.goBack();
  expect(layouts, 'Back').toBe(2);
  await page.focus(e(1));
  expect(layouts, 'Focus on an edge').toBe(3);
  page.reset();
  expect(layouts, 'Reset').toBe(4);
});

describe('a link while something else goes on', () => {
  const LONG = '#view=Whole%20graph&ids=int&id=4&expand=1,2,3&hide=5&without=v:team';
  test.each([0, 1, 2, 3, 4])('another link after %i answers to the first', async (answers) => {
    serve(large());
    const page = await open();
    const go = Array.from({ length: 5 }, () => hold('subgraph'));
    const first = page.paste(LONG);
    for (let i = 0; i < answers; i++) { go[i]?.(); await soon(); }
    const second = page.paste('#view=Whole%20graph&ids=int&show=6');
    for (const f of go) f();
    await Promise.all([first, second]);
    await soon();
    expect(on(page)).toEqual(['6']);
    expect([...page.state.hidden]).toEqual([]);
    expect(location.hash).toBe('#view=Whole%20graph&ids=int&show=6');
    expect(errors()).toEqual([]);
  });
  test('the first of two fails, and the address of the second stays', async () => {
    serve(large());
    const page = await open();
    await meanwhile('search', () => page.paste('#id=nope'), () => page.paste('#ids=int&show=1'));
    expect(location.hash).toBe('#ids=int&show=1');
    expect(on(page)).toEqual(['1']);
    expect(errors()).toEqual([]);
  });
  test('what the first of two links still loads does not come with the second', async () => {
    serve(large());
    const page = await open();
    await meanwhile('subgraph', () => page.paste('#ids=int&expand=1'), () => page.paste('#ids=int&hide=2'));
    expect(on(page)).toEqual(['1']);
    expect([...page.state.vertices.keys()]).toHaveLength(2);
  });
  test('Reset while a link loads ends it', async () => {
    serve(large());
    const page = await open();
    await meanwhile('subgraph', () => page.paste(LONG), () => { page.reset(); });
    expect(on(page)).toEqual(['1', '2']);
    expect([...page.state.hidden]).toEqual([]);
    expect(location.hash).toBe('');
  });
});

describe('no connection', () => {
  test('a link waits for the graph', async () => {
    serve(people());
    failing.add('graph');
    const opening = open('#ids=int&hide=1,2&without=v:team');
    await soon();
    await soon();
    failing.clear();
    await (await import('../../web/src/model/sync.ts')).refresh(); // as the page tries every few seconds
    const page = await opening;
    expect(on(page)).toEqual(['3', '6']);
  });
  test('a link that could not load stays in the address, to try again', async () => {
    serve(large());
    const page = await open();
    failing.add('subgraph');
    await page.paste('#ids=int&show=5');
    expect(location.hash).toBe('#ids=int&show=5');
    expect(errors()).toHaveLength(1);
  });
  test('Focus that failed loads when one comes back to it', async () => {
    serve(large());
    const page = await open();
    failing.add('subgraph');
    await page.focus(v(1));
    expect(on(page)).toEqual(['1', '2']);
    failing.clear();
    await page.focus(v(2));
    await page.goBack();
    expect(on(page)).toEqual(['1', '2', '4']);
  });
});
