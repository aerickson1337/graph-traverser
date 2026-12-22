import assert from 'node:assert/strict';
import { beforeEach, test } from 'vitest';
import { save, saved, state, toEdge, toVertex } from '../../web/src/model/state.ts';
import { keysFor, mixedTypes } from '../../web/src/model/catalog.ts';
import { forServer, guess, learn, matches, matchingProp, parse } from '../../web/src/model/query.ts';
import { caption, captions, nameOf } from '../../web/src/model/look.ts';
import { missingNeighbors, shown } from '../../web/src/model/scope.ts';
import { compareValues } from '../../web/src/views/table.ts';
import { edgesFor } from '../../web/src/views/generate.ts';
import { show } from '../../web/src/lib/value.ts';
import type { Key, Value, VKey } from '../../web/src/model/types.ts';

const typed = (x: number | string): Value => ({ t: typeof x === 'number' ? 'int' : 'string', v: String(x) });
const props = (o: Record<string, number | string>) => Object.entries(o).map(([key, x]) => ({ key, value: typed(x) }));
const vertex = (id: number, label: string, o = {}) => toVertex({ id: typed(id), label, props: props(o) });
const edge = (id: number, out: number, label: string, to: number) => toEdge({ id: typed(id), label, out: typed(out), in: typed(to), props: [] });

beforeEach(() => {
  const vertices = [vertex(1, 'person', { name: 'Ada', age: 41 }), vertex(2, 'person', { age: 'old' }), vertex(3, 'person', { age: 9 }), vertex(4, 'team')];
  const edges = [edge(1, 1, 'knows', 2), edge(2, 1, 'in', 4), edge(3, 3, 'likes', 3)];
  Object.assign(state, { vertices: new Map(vertices.map((v) => [v.key, v])), edges: new Map(edges.map((e) => [e.key, e])), visible: null, hidden: new Set(), selection: [] });
  state.prefs.hideUnconnected = false;
});

const seen = () => { const s = shown(); return [s.vertices.map((v) => show(v.id)).join(), s.edges.map((e) => show(e.id)).join(), s.unconnected]; };

test('an edge shows only with both of its ends', () => {
  assert.deepEqual(seen(), ['1,2,3,4', '1,2,3', 0]);
  state.hidden.add('v:team');
  assert.deepEqual(seen(), ['1,2,3', '1,3', 0]);
  state.visible = new Set<VKey>(['v:int:1', 'v:int:3']);
  assert.deepEqual(seen(), ['1,3', '3', 0]);
});

test('an edge from a vertex to itself does not make it connected, and a selected vertex stays', () => {
  state.prefs.hideUnconnected = true;
  assert.deepEqual(seen(), ['1,2,4', '1,2', 1]);
  state.selection = ['v:int:3'] satisfies Key[];
  assert.deepEqual(seen(), ['1,2,3,4', '1,2,3', 0]);
});

test('neighbour counts outside a narrowed view count each vertex once, not self loops', () => {
  const edges = [edge(1, 1, 'a', 2), edge(2, 1, 'b', 2), edge(3, 1, 'c', 4), edge(4, 3, 'self', 3)];
  const counts = missingNeighbors(['v:int:1', 'v:int:3'], edges, new Set<VKey>(['v:int:1', 'v:int:2']));
  assert.equal(counts.get('v:int:1'), 1, 'vertex 4 is outside, vertex 2 is inside, duplicate edge to 2 counts once');
  assert.equal(counts.get('v:int:3'), 0, 'a self loop is not a neighbour');
});

test('keys come most common first, with their usual type', () => {
  assert.deepEqual(keysFor('vertex', 'person'), [{ key: 'age', type: 'int' }, { key: 'name', type: 'string' }]);
});

test('a match by value wins over one by name', () => {
  const v = vertex(5, 'x', { nameless: 'no', title: 'the name' });
  assert.equal(matchingProp(v, parse('name'))?.key, 'title');
  assert.equal(matches(v, parse('zzz')), false);
});

test('captions are the label, unless the viewer was started with keys, or the user chose one', () => {
  const [ada, old] = [...state.vertices.values()];
  assert.ok(ada && old);
  assert.deepEqual([caption(ada), caption(old)], ['person', 'person']);
  assert.equal(nameOf(old.key), 'person 2'); // in a list, which one
  state.info.caption = { keys: ['code', 'name'], byLabel: {} };
  assert.deepEqual([caption(ada), caption(old)], ['Ada', 'person'], 'the first key each has, else the label');
  state.info.caption = { keys: ['name'], byLabel: { person: 'age' } };
  assert.deepEqual([caption(ada), caption(old)], ['41', 'old'], 'one label its own key');
  captions['person'] = '(id)';
  assert.deepEqual([caption(ada), caption(old)], ['1', '2'], "the user's choice wins");
  captions['person'] = '(label)';
  assert.deepEqual([caption(ada), caption(old)], ['person', 'person']);
  delete captions['person'];
  state.info.caption = { keys: [], byLabel: {} };
});

test('a key the vertex does not have falls back to its label', () => {
  captions['person'] = 'nickname';
  assert.equal(caption({ id: { t: 'int', v: '7' }, label: 'person', props: [] }), 'person');
  delete captions['person'];
});

test('large whole numbers sort right', () => {
  const long = (x: string): Value => ({ t: 'long', v: x });
  const sorted = ['9007199254740993', '-9007199254740993', '9007199254740992', '-9007199254740992', '5'].map(long).sort(compareValues).map((x) => x.v);
  assert.deepEqual(sorted, ['-9007199254740993', '-9007199254740992', '5', '9007199254740992', '9007199254740993']);
  assert.ok(compareValues({ t: 'int', v: '2' }, { t: 'double', v: '10.5' }) < 0);
  assert.ok(compareValues(undefined, long('1')) > 0);
});

test('the number of edges promised follows the proportions', () => {
  const label = (count: number) => ({ label: '', count, seen: 0, props: [] });
  const link = (count: number) => ({ from: '', edge: '', to: '', count });
  const s = { vertices: [label(90), label(300), label(0)], connections: [link(300), link(300), link(0)] };
  assert.equal(edgesFor(s, 391), 601);
});

test('a search term needs a name that the graph has, and else it is text', () => {
  assert.deepEqual(parse('AGE:>30 ada moss label:person'), { text: 'ada moss', terms: [{ key: 'age', op: ':>', value: '30' }, { key: 'label', op: ':', value: 'person' }] });
  assert.deepEqual(parse('name:="Ada Moss"').terms, [{ key: 'name', op: ':=', value: 'Ada Moss' }]);
  for (const text of ['10:30', 'http://x:80/y', 'nope:1', 'a  b', 'say "hi there']) assert.deepEqual(parse(` ${text} `), { text, terms: [] });
});

test('a name that the graph may have is guessed, and known once a search has met it', () => {
  assert.equal(guess('ada moss age:>3'), null, 'nothing to guess');
  assert.deepEqual(guess('STATUS:=packed age:>3 ada'), { text: 'ada', terms: [{ key: 'STATUS', op: ':=', value: 'packed', anyCase: true }, { key: 'age', op: ':>', value: '3' }] });
  const asked = guess('STATUS:=packed');
  assert.ok(asked);
  learn(asked, [vertex(9, 'order', { Status: 'packed', other: 1 })]);
  assert.deepEqual(parse('status:x other:1'), { text: 'other:1', terms: [{ key: 'Status', op: ':', value: 'x' }] });
});

test('search terms compare values, not text', () => {
  const found = (q: string) => [...state.vertices.values()].filter((v) => matches(v, parse(q))).map((v) => show(v.id)).join();
  assert.equal(found('age:>9'), '1');
  assert.equal(found('age:<41'), '3');
  assert.equal(found('age:>8.5 age:<9.5'), '3');
  assert.equal(found('age:'), '1,2,3');
  assert.equal(found('age:=4'), '');
  assert.equal(found('age:4'), '1');
  assert.equal(found('label:team'), '4');
  assert.equal(found('id:=2 old'), '2');
  const with1 = (t: 'long' | 'date', v: string) => ({ ...vertex(9, 'x'), props: [{ key: 'age', value: { t, v } }] });
  assert.equal(matches(with1('long', '9007199254740993'), parse('age:>9007199254740992')), true);
  assert.equal(matches(with1('date', '2026-02-01T00:00:00Z'), parse('age:>2026-01-31')), true);
  assert.equal(matches(with1('date', '2026-02-01T00:00:00Z'), parse('age:>30')), false);
});

test('mixed types come with the usual one first', () => {
  assert.deepEqual(mixedTypes(), [{ label: 'person', key: 'age', types: [{ type: 'int', elements: ['v:int:1', 'v:int:3'] }, { type: 'string', elements: ['v:int:2'] }] }]);
});

test('viewers below different paths keep their settings apart', () => {
  save('probe', location.pathname);
  history.replaceState(null, '', '/northwind/');
  const elsewhere = saved('probe', 'nothing');
  save('probe', location.pathname);
  history.replaceState(null, '', '/');
  assert.deepEqual([elsewhere, saved('probe', 'nothing')], ['nothing', '/']);
});

test('the server is asked only for what can match, in the form that it reads', () => {
  const ask = (key: string, op: ':' | ':>', value: string) => forServer({ text: '', terms: [{ key, op, value }] })?.terms[0]?.value ?? null;
  assert.equal(ask('age', ':>', '30'), '30');
  assert.equal(ask('born', ':>', '2001-02-03'), '2001-02-03');
  assert.equal(ask('born', ':>', '2001-02-03T10:00'), new Date('2001-02-03T10:00').toISOString(), 'local time, as for what is loaded');
  assert.equal(ask('age', ':>', 'old'), null);
  assert.equal(ask('age', ':>', ''), null, 'still typing');
  assert.equal(ask('label', ':>', '3'), null, 'a label has no order');
  assert.equal(ask('label', ':', 'person'), 'person');
});
