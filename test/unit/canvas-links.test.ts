// A link to a canvas shows someone else that canvas. One page does things to its canvas and
// shares it. Others open the link, and have to show the same: that is all there is to it.
import { describe, expect, test } from 'vitest';
import { edge, vertex, type Stub } from '../support/stub.js';
import { check, open, serve, v, e, people, large, type Page } from './pages.ts';
import { show } from '../../web/src/lib/value.ts';
import type { Value } from '../../web/src/model/types.ts';

const views = (): Stub => ({ ...people(), info: { views: [
  { name: 'Teams & co', start: ["g.V().hasLabel('team')"], gives: (g) => g.vertices.filter((x) => x.label === 'team').map((x) => x.id) },
  { name: 'People', start: ["g.V().hasLabel('person')"], time: 'joined', ranges: ['1d', '7d'], gives: (g, range) => g.vertices.filter((x) => x.label === 'person').slice(0, range === '7d' ? 3 : 1).map((x) => x.id) },
  { name: 'Everything', whole: true }] } });

/** The people again, with other ids. */
const named = (ids: (string | number)[]): Stub => {
  const at = (x: Value) => ids[Number(x.v) - 1] ?? Number(x.v);
  const typed = (x: string | number): Value => ({ t: typeof x === 'number' ? 'int' : 'string', v: String(x) });
  const { vertices, edges } = people();
  return { vertices: vertices.map((x) => ({ ...x, id: typed(at(x.id)) })), edges: edges.map((x) => ({ ...x, out: typed(at(x.out)), in: typed(at(x.in)) })) };
};

const ODD = ['a,b', '50%', 'x&y=#z', ' space  ', '%2C', 'é 🚚 "\'(1)'];

const retyped = (graph: Stub, t: 'uuid' | 'long'): Stub => {
  const id = (x: Value) => ({ t, v: t === 'uuid' ? `00000000-0000-4000-8000-00000000000${show(x)}` : show(x) }) as Value;
  return { ...graph, vertices: graph.vertices.map((x) => ({ ...x, id: id(x.id) })), edges: graph.edges.map((x) => ({ ...x, out: id(x.out), in: id(x.in) })) };
};

interface Case { name: string; graph?: () => Stub; does: (page: Page) => unknown; link?: string; shows?: string[] }

const CASES: Case[] = [
  { name: 'nothing done', does: () => 0, link: '#view=Whole%20graph' },
  { name: 'Focus on a vertex', does: (p) => p.focus(v(1)), link: '#view=Whole%20graph&ids=int&id=1', shows: ['1', '2', '4'] },
  { name: 'Focus on an edge whose id a vertex has too', does: (p) => p.focus(e(2)), link: '#view=Whole%20graph&edge=2', shows: ['2', '3'] },
  { name: 'Focus on a loop', does: (p) => p.focus(e(5)), shows: ['3'] },
  { name: 'only the last Focus counts', does: async (p) => { await p.focus(v(1)); await p.focus(v(5)); }, link: '#view=Whole%20graph&ids=int&id=5' },
  { name: 'Expand after Focus', does: async (p) => { await p.focus(v(4)); await p.widen(v(1)); await p.widen(v(2)); }, link: '#view=Whole%20graph&ids=int&id=4&expand=1,2', shows: ['1', '2', '3', '4'] },
  { name: 'Expand that adds nothing', does: async (p) => { await p.focus(v(1)); await p.widen(v(1)); }, link: '#view=Whole%20graph&ids=int&id=1' },
  { name: 'Expand brings back what was hidden', does: async (p) => { await p.focus(v(1)); p.hide([v(2)]); await p.widen(v(1)); }, shows: ['1', '2', '4'] },
  { name: 'Hide after Expand', does: async (p) => { await p.focus(v(1)); await p.widen(v(2)); p.hide([v(2), v(4)]); }, shows: ['1', '3'] },
  { name: 'Hide in the whole graph', does: (p) => p.hide([v(1), v(6)]), link: '#view=Whole%20graph&ids=int&hide=1,6', shows: ['2', '3', '4', '5'] },
  { name: 'Hide everything', does: (p) => p.hide([1, 2, 3, 4, 5, 6].map(v)), shows: [] },
  { name: 'Show only these', does: (p) => { p.showOnly([v(3), v(6)]); }, shows: ['3', '6'] },
  { name: 'a search', does: (p) => p.showFound('label:team'), link: '#view=Whole%20graph&find=label:team', shows: ['4', '5'] },
  { name: 'a search with signs that addresses use', graph: () => ({ vertices: [vertex(1, 'x', { name: '50% & "more" #1+1' }), vertex(2, 'x')], edges: [] }), does: (p) => p.showFound('name:"50% & "'), shows: ['1'] },
  { name: 'a search that finds edges', does: (p) => p.showFound('label:likes'), shows: ['1', '2'] },
  { name: 'Expand after a search', does: async (p) => { await p.showFound('Core'); await p.widen(v(4)); }, shows: ['1', '4'] },
  { name: 'a neighbor chosen in the pane', does: async (p) => { await p.focus(v(4)); p.select([v(5)], { reveal: true }); }, shows: ['1', '4', '5'] },
  { name: 'an edge chosen in the pane', does: async (p) => { await p.focus(v(4)); p.select([e(2)], { reveal: true }); }, shows: ['1', '2', '3', '4'] },
  { name: 'Back takes a step out of the link', does: async (p) => { await p.focus(v(1)); await p.widen(v(2)); await p.goBack(); }, link: '#view=Whole%20graph&ids=int&id=1' },
  { name: 'Back to the whole graph', does: async (p) => { await p.focus(v(1)); await p.goBack(); }, shows: ['1', '2', '3', '4', '5', '6'] },
  { name: 'Back takes out only the last of two that a link writes as one', does: async (p) => { await p.focus(v(4)); await p.widen(v(1)); await p.widen(v(2)); await p.goBack(); }, link: '#view=Whole%20graph&ids=int&id=4&expand=1' },
  { name: 'Reset', does: async (p) => { await p.focus(v(1)); p.toggle('v:team'); p.reset(); }, shows: ['1', '2', '3', '4', '5', '6'] },
  { name: 'Back after Reset', does: async (p) => { await p.focus(v(1)); p.reset(); await p.goBack(); }, shows: ['1', '2', '4'] },
  { name: 'labels turned off', does: async (p) => { await p.focus(v(1)); p.toggle('v:team'); p.toggle('e:member of'); }, shows: ['1', '2'] },
  { name: 'a label that looks like a list', graph: () => ({ vertices: [vertex(1, 'a,b:c'), vertex(2, 'a')], edges: [] }), does: (p) => p.toggle('v:a,b:c'), shows: ['2'] },
  { name: 'a label turned off after the search that found it', does: async (p) => { await p.showFound('label:person'); p.toggle('v:person'); }, shows: [] },
  { name: 'Focus on something whose label is off', does: async (p) => { p.toggle('v:team'); await p.focus(v(4)); }, shows: ['1'] },
  { name: 'Hide unconnected', does: (p) => p.setPref('hideUnconnected', true), link: '#view=Whole%20graph&unconnected=hidden', shows: ['1', '2', '3', '4', '5'] },
  { name: 'Hide unconnected, with one that stays because it is selected', does: (p) => { p.setPref('hideUnconnected', true); p.select([v(6)]); }, shows: ['1', '2', '3', '4', '5', '6'] },
  { name: 'nothing selected after Focus', does: async (p) => { await p.focus(v(1)); p.select([]); }, link: '#view=Whole%20graph&ids=int&id=1&select=' },
  { name: 'something else selected after Focus', does: async (p) => { await p.focus(v(1)); p.select([v(2)]); }, link: '#view=Whole%20graph&ids=int&id=1&select=2' },
  { name: 'vertices and edges selected', does: (p) => p.select([v(1), e(1), v(2), e(6)]) },
  { name: 'only an edge selected, whose id a vertex has too', does: (p) => p.select([e(3)]) },
  { name: 'a new vertex on a canvas that shows a part', does: async (p) => { await p.focus(v(1)); p.putVertex(await p.make('team')); }, shows: ['1', '2', '4', '9012'] },
  { name: 'a new vertex, and Back', does: async (p) => { await p.focus(v(1)); p.putVertex(await p.make('team')); await p.focus(v(5)); await p.goBack(); }, shows: ['1', '2', '4', '9012'] },

  { name: 'large: Focus on what is loaded', graph: large, does: (p) => p.focus(v(2)), shows: ['1', '2', '3'] },
  { name: 'large: Expand without Focus', graph: large, does: (p) => p.widen(v(2)), shows: ['1', '2', '3'] },
  { name: 'large: a search beyond what is loaded', graph: large, does: (p) => p.showFound('label:team'), shows: ['4', '5'] },
  { name: 'large: a search for the table while only a part shows', graph: large, does: async (p) => { p.showOnly([v(1), v(2)]); await p.loadFound('label:team'); }, link: '#view=Whole%20graph&ids=int&show=1,2', shows: ['1', '2'] },
  { name: 'large: a search of which the server gives only some, with others loaded before', graph: () => ({ ...large(), hits: 1 }), does: async (p) => { await p.showFound('Edge'); await p.showFound('label:team'); }, shows: ['4', '5'] },
  { name: 'large: the same for the table', graph: () => ({ ...large(), hits: 1 }), does: async (p) => { await p.loadFound('Edge'); await p.loadFound('label:team'); }, shows: ['1', '2', '4', '5'] },
  { name: 'large: a search that keeps the rest, as in the table', graph: large, does: (p) => p.loadFound('label:team'), shows: ['1', '2', '4', '5'] },
  { name: 'large: a hit chosen that was not loaded', graph: large, does: (p) => p.choose(p.toVertex(vertex(5, 'team', { name: 'Edge' }))), shows: ['1', '2', '5'] },
  { name: 'large: an edge chosen that was not loaded', graph: large, does: (p) => p.choose(p.toEdge(edge(4, 3, 'member of', 5))), shows: ['1', '2', '3', '5'] },
  { name: 'large: a hit chosen after Focus', graph: large, does: async (p) => { await p.focus(v(1)); await p.choose(p.toVertex(vertex(5, 'team', { name: 'Edge' }))); }, shows: ['1', '2', '4', '5'] },
  { name: 'large: Hide, then more', graph: large, does: async (p) => { await p.widen(v(1)); p.hide([v(1)]); await p.widen(v(2)); }, shows: ['1', '2', '3', '4'] },
  { name: 'large: Show only these, not all of which another page loads', graph: large, does: async (p) => { await p.showFound('label:team'); await p.widen(v(5)); p.showOnly([v(5), v(3)]); }, shows: ['3', '5'] },

  { name: 'the first view', graph: views, does: () => 0, link: '#view=Teams%20%26%20co', shows: ['4', '5'] },
  { name: 'another view', graph: views, does: (p) => p.openNamed('People', false), link: '#view=People&range=1d', shows: ['1'] },
  { name: 'another range', graph: views, does: async (p) => { await p.openNamed('People', false); await p.openRange('7d'); }, link: '#view=People&range=7d', shows: ['1', '2', '3'] },
  { name: 'Expand in a view', graph: views, does: (p) => p.widen(v(4)), shows: ['1', '4', '5'] },
  { name: 'Focus in a view, then out of it', graph: views, does: async (p) => { await p.focus(v(4)); await p.widen(v(1)); }, shows: ['1', '2', '4'] },
  { name: 'Back in a view lets go of what came', graph: views, does: async (p) => { await p.widen(v(4)); await p.widen(v(1)); await p.goBack(); }, shows: ['1', '4', '5'] },
  { name: 'Reset in a view, and Back', graph: views, does: async (p) => { await p.widen(v(4)); p.reset(); await p.goBack(); }, shows: ['1', '4', '5'] },
  { name: 'Focus, then all of a view with what was added', graph: views, does: async (p) => { await p.widen(v(4)); await p.focus(v(4)); p.showOnly(null); }, shows: ['1', '4', '5'] },
  { name: 'steps of one view are gone in the next', graph: views, does: async (p) => { await p.widen(v(4)); await p.openNamed('Everything', false); }, link: '#view=Everything' },
  { name: 'a new vertex that a view does not have, and Back', graph: views, does: async (p) => { await p.widen(v(4)); p.putVertex(await p.make('person')); await p.goBack(); }, shows: ['4', '5', '9012'] },
  { name: 'a new vertex that a view does not have', graph: views, does: async (p) => { p.putVertex(await p.make('person')); }, shows: ['4', '5', '9012'] },

  ...ODD.map((id, i): Case => ({ name: `an id such as ${JSON.stringify(id)}`, graph: () => ({ ...named(ODD), limit: 1 }),
    does: async (p) => { await p.showFound('label:person'); await p.widen(v(ODD[2] ?? '')); p.hide([v(ODD[(i + 1) % 6] ?? '')]); p.select([v(id)], { reveal: true }); } })),
  { name: 'UUIDs', graph: () => retyped(large(), 'uuid'), does: async (p) => { await p.showFound('Core'); await p.widen('v:uuid:00000000-0000-4000-8000-000000000004'); } },
  { name: 'long numbers', graph: () => retyped(large(), 'long'), does: async (p) => { await p.showFound('Core'); await p.widen('v:long:4'); p.hide(['v:long:4']); } },
  { name: 'the number 5 and the text 5', graph: () => ({ ...named([1, '1', 'int:1', 4, '4', 6]), limit: 1 }),
    does: async (p) => { await p.showFound('label:team'); await p.widen(v('4')); p.hide([v(4)]); p.select([v('int:1')]); } },
  { name: 'ids that are no plain text', graph: () => { const g = people(); const id: Value = { t: 'list', v: [{ t: 'int', v: '1' }, { t: 'int', v: '2' }] }; return { vertices: g.vertices.map((x) => (x.id.v === '1' ? { ...x, id } : x)), edges: [] }; },
    does: (p) => p.focus('v:{"t":"list","v":[{"t":"int","v":"1"},{"t":"int","v":"2"}]}') },
];

describe('a link shows the canvas that it was copied from', () => {
  test.each(CASES)('$name', async ({ graph = people, does, link, shows }) => {
    serve(graph());
    const page = await open();
    await does(page);
    if (shows) expect(page.shown().vertices.map((x) => show(x.id)).sort()).toEqual(shows);
    const copied = await check(page);
    if (link !== undefined) expect(copied).toBe(link);
  });
});
