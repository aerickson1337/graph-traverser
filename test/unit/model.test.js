import assert from 'node:assert/strict';
import { beforeEach, test } from 'vitest';
import { state, toEdge, toVertex } from '../../web/js/model/state.js';
import { keysFor, mixedTypes } from '../../web/js/model/catalog.js';
import { matches, matchingProp, parse } from '../../web/js/model/query.js';
import { caption, captions } from '../../web/js/model/look.js';
import { shown } from '../../web/js/model/scope.js';
import { compareValues } from '../../web/js/views/table.js';
import { edgesFor } from '../../web/js/views/generate.js';

const typed = (x) => ({ t: typeof x === 'number' ? 'int' : 'string', v: String(x) });
const props = (o) => Object.entries(o).map(([key, x]) => ({ key, value: typed(x) }));
const vertex = (id, label, o = {}) => toVertex({ id: typed(id), label, props: props(o) });
const edge = (id, out, label, to) => toEdge({ id: typed(id), label, out: typed(out), in: typed(to), props: [] });

beforeEach(() => {
  const vertices = [vertex(1, 'person', { name: 'Ada', age: 41 }), vertex(2, 'person', { age: 'old' }), vertex(3, 'person', { age: 9 }), vertex(4, 'team')];
  const edges = [edge(1, 1, 'knows', 2), edge(2, 1, 'in', 4), edge(3, 3, 'likes', 3)];
  Object.assign(state, { vertices: new Map(vertices.map((v) => [v.key, v])), edges: new Map(edges.map((e) => [e.key, e])), visible: null, hidden: new Set(), selection: [] });
  state.prefs.hideUnconnected = false;
});

const seen = () => { const s = shown(); return [s.vertices.map((v) => v.id.v).join(), s.edges.map((e) => e.id.v).join(), s.unconnected]; };

test('an edge shows only with both of its ends', () => {
  assert.deepEqual(seen(), ['1,2,3,4', '1,2,3', 0]);
  state.hidden.add('v:team');
  assert.deepEqual(seen(), ['1,2,3', '1,3', 0]);
  state.visible = new Set(['v:int:1', 'v:int:3']);
  assert.deepEqual(seen(), ['1,3', '3', 0]);
});

test('an edge from a vertex to itself does not make it connected, and a selected vertex stays', () => {
  state.prefs.hideUnconnected = true;
  assert.deepEqual(seen(), ['1,2,4', '1,2', 1]);
  state.selection = ['v:int:3'];
  assert.deepEqual(seen(), ['1,2,3,4', '1,2,3', 0]);
});

test('keys come most common first, with their usual type', () => {
  assert.deepEqual(keysFor('vertex', 'person'), [{ key: 'age', type: 'int' }, { key: 'name', type: 'string' }]);
});

test('a match by value wins over one by name', () => {
  const v = vertex(5, 'x', { nameless: 'no', title: 'the name' });
  assert.equal(matchingProp(v, parse('name')).key, 'title');
  assert.equal(matches(v, parse('zzz')), false);
});

test('captions fall back to the id, and can be chosen', () => {
  const [ada, old] = state.vertices.values();
  assert.deepEqual([caption(ada), caption(old)], ['Ada', '2']);
  captions.person = 'age';
  assert.deepEqual([caption(ada), caption(old)], ['41', 'old']);
  delete captions.person;
});

test('large whole numbers sort right', () => {
  const long = (x) => ({ t: 'long', v: x });
  const sorted = ['9007199254740993', '-9007199254740993', '9007199254740992', '-9007199254740992', '5'].map(long).sort(compareValues).map((x) => x.v);
  assert.deepEqual(sorted, ['-9007199254740993', '-9007199254740992', '5', '9007199254740992', '9007199254740993']);
  assert.ok(compareValues({ t: 'int', v: '2' }, { t: 'double', v: '10.5' }) < 0);
  assert.ok(compareValues(undefined, long('1')) > 0);
});

test('the number of edges promised follows the proportions', () => {
  const s = { vertices: [{ count: 90 }, { count: 300 }, { count: 0 }], connections: [{ count: 300 }, { count: 300 }, { count: 0 }] };
  assert.equal(edgesFor(s, 391), 601);
});

test('a search term needs a name that the graph has, and else it is text', () => {
  assert.deepEqual(parse('AGE:>30 ada moss label:person'), { text: 'ada moss', terms: [{ key: 'age', op: ':>', value: '30' }, { key: 'label', op: ':', value: 'person' }] });
  assert.deepEqual(parse('name:="Ada Moss"').terms, [{ key: 'name', op: ':=', value: 'Ada Moss' }]);
  for (const text of ['10:30', 'http://x:80/y', 'nope:1', 'a  b', 'say "hi there']) assert.deepEqual(parse(` ${text} `), { text, terms: [] });
});

test('search terms compare values, not text', () => {
  const found = (q) => [...state.vertices.values()].filter((v) => matches(v, parse(q))).map((v) => v.id.v).join();
  assert.equal(found('age:>9'), '1');
  assert.equal(found('age:<41'), '3');
  assert.equal(found('age:>8.5 age:<9.5'), '3');
  assert.equal(found('age:'), '1,2,3');
  assert.equal(found('age:=4'), '');
  assert.equal(found('age:4'), '1');
  assert.equal(found('label:team'), '4');
  assert.equal(found('id:=2 old'), '2');
  const with1 = (t, v) => ({ ...vertex(9, 'x'), props: [{ key: 'age', value: { t, v } }] });
  assert.equal(matches(with1('long', '9007199254740993'), parse('age:>9007199254740992')), true);
  assert.equal(matches(with1('date', '2026-02-01T00:00:00Z'), parse('age:>2026-01-31')), true);
  assert.equal(matches(with1('date', '2026-02-01T00:00:00Z'), parse('age:>30')), false);
});

test('mixed types come with the usual one first', () => {
  assert.deepEqual(mixedTypes(), [{ label: 'person', key: 'age', types: [{ type: 'int', elements: ['v:int:1', 'v:int:3'] }, { type: 'string', elements: ['v:int:2'] }] }]);
});
