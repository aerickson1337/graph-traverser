// Canvases that the steps alone do not explain any more when someone shares them, and what a link leaves alone.
import { describe, expect, test } from 'vitest';
import { show } from '../../web/src/lib/value.ts';
import { edge, vertex, type Graph, type Stub } from '../support/stub.js';
import { calls, check, e, large, open, people, serve, v, type Page } from './pages.ts';
import type { Value } from '../../web/src/model/types.ts';

describe('what happened to the canvas before Share, on a graph that is the same since', () => {
  const lose = (its: Graph, page: Page, ...ids: number[]) => {
    const has = (x: Value) => ids.map(String).includes(show(x));
    its.vertices = its.vertices.filter((x) => !has(x.id));
    its.edges = its.edges.filter((x) => !has(x.out) && !has(x.in));
    page.dropElements(ids.map(v));
  };
  const loseEdge = (its: Graph, id: number) => { its.edges = its.edges.filter((x) => show(x.id) !== String(id)); };
  const BEFORE: { name: string; graph?: () => Stub; does: (page: Page, its: Graph) => unknown; shows: string[]; link?: string }[] = [
    { name: 'Focus, and the vertex deleted', does: async (p, g) => { await p.focus(v(1)); lose(g, p, 1); }, shows: ['2', '4'], link: '#view=Whole%20graph&ids=int&show=2,4' },
    { name: 'Focus on an edge, and that deleted', does: async (p, g) => { await p.focus(e(3)); loseEdge(g, 3); p.dropElements([e(3)]); }, shows: ['1', '4'] },
    { name: 'Expand, and the vertex deleted', does: async (p, g) => { await p.focus(v(1)); await p.widen(v(2)); lose(g, p, 2); }, shows: ['1', '3', '4'] },
    { name: 'Focus, and someone deletes an edge', does: async (p, g) => { await p.focus(v(1)); loseEdge(g, 3); await p.refresh(); }, shows: ['1', '2', '4'] },
    { name: 'Focus, and someone connects two that were there', does: async (p, g) => { await p.focus(v(1)); g.edges.push(edge(9, 1, 'knows', 6)); await p.refresh(); }, shows: ['1', '2', '4'], link: '#view=Whole%20graph&ids=int&id=1&hide=6&select=1' },
    { name: 'a search, and what it found renamed', does: async (p, g) => { await p.showFound('Core'); const [x] = g.vertices.filter((y) => show(y.id) === '4'); if (x) x.props = vertex(4, 'team', { name: 'Kern' }).props; await p.refresh(); }, shows: ['4'] },
    { name: 'a search, and one more renamed to fit', does: async (p, g) => { await p.showFound('Core'); const [x] = g.vertices.filter((y) => show(y.id) === '6'); if (x) x.props = vertex(6, 'person', { name: 'Core' }).props; await p.refresh(); }, shows: ['4'] },
    { name: 'all that was shown deleted', does: async (p, g) => { p.showOnly([v(3)]); lose(g, p, 3); await Promise.resolve(); }, shows: [], link: '#view=Whole%20graph&show=' },
    { name: 'large: Hide, more, and Back', graph: large, does: async (p) => { p.hide([v(1)]); await p.widen(v(2)); await p.goBack(); }, shows: ['2'], link: '#view=Whole%20graph&ids=int&hide=1' },
    { name: 'large: Hide, a search, and Back', graph: large, does: async (p) => { p.hide([v(1)]); await p.showFound('label:team'); await p.goBack(); }, shows: ['2'] },
    { name: 'large: Hide, Focus, and Back', graph: large, does: async (p) => { p.hide([v(1)]); await p.focus(v(2)); await p.goBack(); }, shows: ['2'] },
    { name: 'large: a lot of neighbors, and Back', graph: large, does: async (p) => { await p.focus(v(1)); await p.goBack(); p.select([]); }, shows: ['1', '2'], link: '#view=Whole%20graph' },
    { name: 'large: a lot of neighbors, and Reset', graph: large, does: async (p) => { await p.focus(v(1)); p.reset(); p.select([]); }, shows: ['1', '2'], link: '#view=Whole%20graph' },
    { name: 'more neighbors than a page gets', graph: () => ({ ...large(), limit: 1, neighbors: 1 }), does: (p) => p.focus(v(1)), shows: ['1', '2'] },
    { name: 'two edges with the ids 2 and "2"', graph: () => { const g = people(); g.edges.push(edge('2', 5, 'knows', 6)); return g; }, does: (p) => p.focus(e('2')), shows: ['5', '6'], link: '#view=Whole%20graph&edge=string:2' },
  ];
  test.each(BEFORE)('$name', async ({ graph = people, does, shows, link }) => {
    const its = serve(graph());
    const page = await open();
    await does(page, its);
    expect(page.shown().vertices.map((x) => show(x.id)).sort()).toEqual(shows);
    if (link) expect(page.link()).toBe(link);
    await check(page);
  });
  test('Back leaves nothing of a link to what the view does not have', async () => {
    serve({ ...people(), info: { views: [{ name: 'Teams', start: ['t'], gives: (g) => g.vertices.filter((x) => x.label === 'team').map((x) => x.id) }] } });
    const page = await open('#view=Teams&ids=int&id=6');
    expect(page.shown().vertices).toHaveLength(1);
    await page.goBack();
    expect(page.shown().vertices.map((x) => show(x.id)).sort()).toEqual(['4', '5']);
  });
  test('Expand takes in what someone else connected meanwhile', async () => {
    const its = serve({ ...people(), info: { views: [{ name: 'All but Dee', start: ['t'], gives: (g) => g.vertices.filter((x) => show(x.id) !== '6').map((x) => x.id) }] } });
    const page = await open();
    await page.focus(v(1));
    its.vertices.push(vertex(7, 'person'));
    its.edges.push(edge(7, 7, 'knows', 1));
    await page.widen(v(2));
    expect(page.shown().vertices.map((x) => show(x.id)).sort()).toEqual(['1', '2', '3', '4', '7']);
  });
  test('Hide unconnected of a link is not kept for the reader, whatever else is set', async () => {
    serve(people());
    const page = await open('#unconnected=hidden');
    page.setPref('labels', 'all');
    expect(JSON.parse(localStorage.getItem('gt.prefs') ?? '{}')).toMatchObject({ labels: 'all', hideUnconnected: false });
  });
  test('the same id a thousand times is asked for once', async () => {
    serve(large());
    calls.length = 0;
    await open(`#ids=int&id=1&expand=${Array(1000).fill('2').join()}`);
    expect(calls.filter((x) => x === 'subgraph')).toHaveLength(2);
  });
  test('it goes to the graph, also from another tab', async () => {
    serve(people());
    const page = await open();
    page.setView('table');
    await page.paste('#ids=int&show=1');
    expect(page.state.view).toBe('graph');
  });
  test('a link is quick to make after many steps', async () => {
    const many = Array.from({ length: 1900 }, (_, i) => vertex(i, 'x'));
    serve({ vertices: many, edges: [] });
    const page = await open();
    for (const x of many.slice(0, 1500)) page.hide([page.toVertex(x).key]);
    const from = performance.now();
    page.link();
    expect(performance.now() - from).toBeLessThan(500);
  });
});
