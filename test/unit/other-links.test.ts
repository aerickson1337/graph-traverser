// Links that do not simply repeat a canvas: the graph changed, someone wrote them by hand, or they are refused.
import { describe, expect, test } from 'vitest';
import { show } from '../../web/src/lib/value.ts';
import { edge, vertex, type Graph, type Stub } from '../support/stub.js';
import { calls, errors, large, open, people, serve, v, type Page } from './pages.ts';
import type { Value } from '../../web/src/model/types.ts';

describe('a link to a graph that changed since', () => {
  const gone = (graph: Graph, ...ids: number[]) => {
    const has = (x: Value) => ids.map(String).includes(show(x));
    graph.vertices = graph.vertices.filter((x) => !has(x.id));
    graph.edges = graph.edges.filter((x) => !has(x.out) && !has(x.in));
  };
  const LATER: { name: string; graph?: () => Stub; does: (page: Page) => unknown; then: (graph: Graph) => void; shows: string[]; says?: string }[] = [
    { name: 'a neighbor more', does: (p) => p.focus(v(1)), then: (g) => { g.vertices.push(vertex(7, 'person')); g.edges.push(edge(7, 7, 'knows', 1)); }, shows: ['1', '2', '4', '7'] },
    { name: 'something more that a search finds', does: (p) => p.showFound('label:team'), then: (g) => { g.vertices.push(vertex(7, 'team')); }, shows: ['4', '5', '7'] },
    { name: 'something more that is on nobody\'s canvas', does: (p) => p.showOnly([v(3), v(6)]), then: (g) => { g.vertices.push(vertex(7, 'team')); }, shows: ['3', '6'] },
    { name: 'the vertex itself is gone', does: (p) => p.focus(v(1)), then: (g) => { gone(g, 1); }, shows: ['2', '3', '4', '5', '6'], says: 'The link is to 1, and nothing in the graph has that id.' },
    { name: 'one of those shown is gone', does: (p) => p.showOnly([v(3), v(6)]), then: (g) => { gone(g, 6); }, shows: ['3'], says: '1 vertex of the link is not in the graph any more.' },
    { name: 'two are gone', graph: large, does: async (p) => { await p.showFound('label:team'); p.showOnly([v(4), v(5)]); await p.widen(v(4)); }, then: (g) => { gone(g, 4, 5); }, shows: [], says: '3 vertices of the link are not in the graph any more.' },
    { name: 'one that was expanded is gone', does: async (p) => { await p.focus(v(4)); await p.widen(v(1)); }, then: (g) => { gone(g, 1); }, shows: ['4'], says: '1 vertex of the link is not in the graph any more.' },
    { name: 'one that was hidden is gone', does: async (p) => { await p.focus(v(1)); p.hide([v(2)]); }, then: (g) => { gone(g, 2); }, shows: ['1', '4'] },
    { name: 'what was selected is gone', does: async (p) => { await p.focus(v(1)); p.select([v(2)]); }, then: (g) => { gone(g, 2); }, shows: ['1', '4'] },
    { name: 'nothing matches any more', does: (p) => p.showFound('label:team'), then: (g) => { gone(g, 4, 5); }, shows: ['1', '2', '3', '6'], says: 'The link is to a search, and nothing matches label:team.' },
    { name: 'a label that nothing has any more', does: (p) => p.toggle('v:team'), then: (g) => { gone(g, 4, 5); }, shows: ['1', '2', '3', '6'] },
  ];
  test.each(LATER)('$name', async ({ graph = people, does, then, shows, says }) => {
    const its = serve(graph());
    const page = await open();
    await does(page);
    const link = page.link();
    then(its);
    const other = await open(link);
    expect(other.shown().vertices.map((x) => show(x.id)).sort()).toEqual(shows);
    expect(errors()).toEqual(says ? [says] : []);
  });
});

describe('someone else changes the graph while a canvas is open', () => {
  const near = (id: number, other: number) => (g: Graph) => { g.vertices.push(vertex(id, 'person')); g.edges.push(edge(id, id, 'knows', other)); };
  const MEANWHILE: { name: string; graph?: () => Stub; does: (page: Page) => unknown; change: (graph: Graph) => void; shows: string[]; link?: string }[] = [
    { name: 'a neighbor of the vertex', does: (p) => p.focus(v(1)), change: near(7, 1), shows: ['1', '2', '4', '7'] },
    { name: 'a neighbor of its neighbor', does: (p) => p.focus(v(1)), change: near(7, 2), shows: ['1', '2', '4', '7'] },
    { name: 'something next to what a search found', does: (p) => p.showFound('label:team'), change: near(7, 4), shows: ['4', '5', '7'] },
    { name: 'something next to one of these', does: (p) => p.showOnly([v(3), v(6)]), change: near(7, 6), shows: ['3', '6', '7'] },
    { name: 'something elsewhere', does: (p) => p.focus(v(1)), change: near(7, 6), shows: ['1', '2', '4'] },
    { name: 'something after Hide', does: (p) => { p.hide([v(2)]); }, change: near(7, 6), shows: ['1', '3', '4', '5', '6', '7'], link: '#view=Whole%20graph&ids=int&hide=2' },
  ];
  test.each(MEANWHILE)('$name', async ({ graph = people, does, change, shows, link: expected }) => {
    const its = serve(graph());
    const page = await open();
    await does(page);
    change(its);
    await page.refresh();
    expect(page.shown().vertices.map((x) => show(x.id)).sort()).toEqual(shows);
    const [link, seen] = [page.link(), page.seen()];
    if (expected) expect(link).toBe(expected);
    expect((await open(link)).seen(), link).toEqual(seen); // its own link can be shorter: Focus finds what is new by itself
  });
  test('what they delete leaves the canvas, also for what counts the vertices on it', async () => {
    const its = serve(people());
    const page = await open();
    await page.focus(v(1));
    its.vertices = its.vertices.filter((x) => show(x.id) !== '2');
    its.edges = its.edges.filter((x) => show(x.out) !== '2' && show(x.in) !== '2');
    await page.refresh();
    expect([...page.state.visible ?? []].sort()).toEqual([v(1), v(4)]);
  });
  test('the address keeps its link, and Back does not stop at what they did', async () => {
    const its = serve(people());
    const page = await open('#view=Whole%20graph&ids=int&id=1');
    near(7, 2)(its);
    await page.refresh();
    page.emit('labels'); // the page looks at its address again
    expect(page.shown().vertices).toHaveLength(4);
    expect(location.hash).toBe('#view=Whole%20graph&ids=int&id=1');
    await page.widen(v(2));
    await page.goBack();
    expect(page.shown().vertices.map((x) => show(x.id)).sort()).toEqual(['1', '2', '4', '7']);
    await page.goBack();
    expect(page.shown().vertices).toHaveLength(7);
  });
});

describe('a link that someone wrote, or that a program broke', () => {
  test('id= is for vertices only, also when an edge has that id', async () => {
    const graph = people();
    graph.edges.push(edge('sold', 1, 'knows', 6));
    serve(graph);
    const page = await open('#id=sold');
    expect(errors()).toEqual(['The link is to sold, and nothing in the graph has that id.']);
    await page.paste('#edge=sold');
    expect(page.shown().vertices.map((x) => show(x.id)).sort()).toEqual(['1', '6']);
  });
  const ALL = ['1', '2', '3', '4', '5', '6'];
  const HANDS: [hash: string, shows: string[], says?: string][] = [
    ['#id=1', ['1', '2', '4']],
    ['#id=%31', ['1', '2', '4']],
    ['#edge=2', ['2', '3']],
    ['#id=1&expand=2', ['1', '2', '3', '4']],
    ['#id=1&expand=2,3&hide=1', ['2', '3', '4', '5']],
    ['#id=1&id=5', ['3', '5']],
    ['#find=label:team', ['4', '5']],
    ['#find=label:team&expand=4', ['1', '4', '5']],
    ['#show=4,,5,', ['4', '5']],
    ['#show=4,4', ['4']],
    ['#hide=1,2', ['3', '4', '5', '6']],
    ['#hide=%zz,1', ['2', '3', '4', '5', '6']],
    ['#hide=100%25', ALL],
    ['#without=v:team', ['1', '2', '3', '6']],
    ['#unconnected=hidden', ['1', '2', '3', '4', '5']],
    ['#unconnected=what', ALL],
    ['#select=1', ALL],
    ['#', ALL],
    ['#section-2', ALL],
    ['#constructor=1&__proto__=2&toString=3', ALL],
    ['#id=&find=&expand=', ALL],
    ['#show=', []],
    ['#id=1&select=', ['1', '2', '4']],
    ['#id=nope', ALL, 'The link is to nope, and nothing in the graph has that id.'],
    ['#ids=int&id=nope', ALL, 'The link is to nope, and nothing in the graph has that id.'],
    ['#ids=string&id=1', ALL, 'The link is to 1, and nothing in the graph has that id.'],
    ['#ids=nonsense&id=1', ALL, 'The link is to 1, and nothing in the graph has that id.'],
    ['#ids=mixed&show=int:1,int:9,x', ['1'], '2 vertices of the link are not in the graph any more.'],
    ['#edge=99', ALL, 'The link is to 99, and nothing in the graph has that id.'],
    ['#view=nope&id=1', ['1', '2', '4'], 'The link is to a view called nope, which there is not.'],
    ['#view=Whole%20graph&range=99y', ALL],
    ['#id=1&expand=2,9', ['1', '2', '3', '4'], '1 vertex of the link is not in the graph any more.'],
    ['#id=1&expa', ['1', '2', '4']],
  ];
  test.each(HANDS)('%s', async (hash, shows, says) => {
    serve(people());
    const page = await open(hash);
    expect(page.shown().vertices.map((x) => show(x.id)).sort()).toEqual(shows);
    expect(errors()).toEqual(says ? [says] : []);
  });
});

describe('the address', () => {
  const linked = async () => { serve(people()); return open('#view=Whole%20graph&ids=int&id=1&expand=2'); };
  const CHANGES: Record<string, (p: Page) => unknown> = {
    Expand: (p) => p.widen(v(3)), Hide: (p) => p.hide([v(2)]), Focus: (p) => p.focus(v(5)), Back: (p) => p.goBack(), Reset: (p) => p.reset(), 'a label': (p) => p.toggle('v:team'), 'a search': (p) => p.showFound('label:team'),
    'Hide unconnected': (p) => p.setPref('hideUnconnected', true), 'another view': (p) => p.openNamed('Whole graph', false),
  };
  test.each(Object.entries(CHANGES))('forgets the link after %s', async (_, change) => {
    const page = await linked();
    expect(location.hash).not.toBe('');
    await change(page);
    expect(location.hash).toBe('');
  });
  test('keeps it while one only looks', async () => {
    const page = await linked();
    page.select([v(2)]);
    await page.refresh();
    expect(location.hash).toBe('#view=Whole%20graph&ids=int&id=1&expand=2');
  });
  test('leaves alone what is not ours', async () => {
    serve(people());
    const page = await open('#section-2');
    await page.focus(v(1));
    expect(location.hash).toBe('#section-2');
  });
});

describe('what a link does not do', () => {
  test('it does not search the whole graph for ids whose type it says', async () => {
    serve(large());
    const page = await open();
    await page.showFound('label:team');
    await page.widen(v(5));
    page.showOnly([v(5), v(3)]);
    const link = page.link();
    calls.length = 0;
    await open(link);
    expect(calls).not.toContain('search');
  });
  test('it does not change what the reader has set', async () => {
    serve(people());
    await open('#unconnected=hidden');
    expect(localStorage.getItem('gt.prefs')).toBeNull();
  });
  test('it stays short, and says so if it cannot', async () => {
    const many = Array.from({ length: 1500 }, (_, i) => vertex(i, 'x'));
    serve({ vertices: many, edges: many.slice(1).map((_, i) => edge(i, 0, 'to', i + 1)) });
    const page = await open();
    await page.focus(v(0));
    expect(page.shown().vertices).toHaveLength(1500);
    expect(page.link().length).toBeLessThan(50);
    page.select([...page.state.vertices.keys()]);
    expect(page.link()).toBe('#view=Whole%20graph&ids=int&id=0');
    page.showOnly([...page.state.vertices.keys()].slice(1));
    expect(page.link()).toBe('');
    expect(errors()[0]).toMatch(/^A link to this canvas would have [\d,]+ characters/);
  });
  test('it does not offer a view that only this browser has', async () => {
    serve(people());
    const page = await open();
    await page.keepView({ name: 'Mine', start: ["g.V().hasLabel('team')"] });
    expect(page.link()).toBe('');
    expect(errors()[0]).toContain('saved in this browser only');
  });
});
