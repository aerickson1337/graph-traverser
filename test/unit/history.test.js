import assert from 'node:assert/strict';
import { test } from 'vitest';
import { BLIND, History, MOST, bins } from '../../web/js/model/history.js';
import { compare, describe } from '../../web/js/model/diff.js';

const change = (key, what = 'changed') => ({ key, what, label: 'person' });
const prop = (key, t, v, more) => ({ key, value: { t, v }, ...more });
const el = (props, more) => ({ key: 'v:1', label: 'person', props, ...more });
const told = (before, after) => describe({ what: 'changed', before: el(...before), after: el(...after) });

test('a long time without a look is a gap, and a short one is not', () => {
  const h = new History();
  assert.equal(h.look(1000), undefined);
  assert.equal(h.look(1000 + BLIND), undefined);
  assert.equal(h.look(2001 + 2 * BLIND, 'no connection'), 1000 + BLIND);
  assert.deepEqual(h.gaps, [{ from: 1000 + BLIND, to: 2001 + 2 * BLIND, why: 'no connection' }]);
});

test('a gap shows while it lasts, without being noted twice', () => {
  const h = new History();
  assert.deepEqual(h.gapsUntil(1e9), []);
  h.look(0);
  assert.equal(h.gapsUntil(BLIND).length, 0);
  assert.deepEqual(h.gapsUntil(BLIND + 1, 'not watching'), [{ from: 0, to: BLIND + 1, why: 'not watching' }]);
  assert.equal(h.gaps.length, 0);
});

test('the newest come first, and the oldest go when there are too many', () => {
  const h = new History();
  h.add(1, []);
  assert.equal(h.batches.length, 0);
  h.add(1, [change('a')]);
  h.add(2, Array.from({ length: MOST - 1 }, (_, i) => change(`b${i}`)));
  assert.equal(h.entries().length, MOST);
  h.add(3, [change('c')]);
  assert.deepEqual(h.batches.map((b) => b.at), [3, 2]);
  assert.deepEqual(h.entries((c) => c.key === 'c').map((e) => e.batch.at), [3]);
});

test('one change of too many elements says how many are left out', () => {
  const h = new History();
  h.add(1, Array.from({ length: MOST + 7 }, (_, i) => change(`b${i}`)));
  assert.deepEqual([h.entries().length, h.batches[0].more], [MOST, 7]);
});

test('bins count what they cover, and nothing outside of the time asked for', () => {
  const h = new History();
  h.add(5, [change('old')]);
  h.add(100, [change('a', 'added'), change('b', 'added')]);
  h.add(104, [change('c', 'removed')]);
  h.add(200, [change('d')]);
  const got = bins(h.batches, 100, 200, 10).sort((a, b) => a.i - b.i);
  assert.deepEqual(got.map(({ i, added, changed, removed }) => [i, added, changed, removed]), [[0, 2, 0, 1], [9, 0, 1, 0]]);
  assert.equal(got[0].batch.at, 104);
});

test('a change is told with the old and the new value', () => {
  assert.equal(told([[prop('age', 'int', '1')]], [[prop('age', 'int', '2')]]), 'age: 1 → 2');
  assert.equal(told([[prop('age', 'int', '1')]], [[prop('age', 'string', '1')]]), 'age: 1 (int) → 1 (string)');
  assert.equal(told([[]], [[prop('age', 'int', '2')]]), 'age added: 2');
  assert.equal(told([[prop('age', 'int', '1')]], [[]]), 'age removed, was 1');
  assert.equal(told([[prop('tag', 'string', 'a')]], [[prop('tag', 'string', 'a'), prop('tag', 'string', 'b')]]), 'tag: a → a, b');
});

test('a change that no value shows is told as well', () => {
  const p = (more) => [[prop('age', 'int', '1', more)]];
  assert.equal(told(p({ id: 1 }), p({ id: 2 })), 'written again, with the same values');
  assert.equal(told(p({}), p({ meta: [prop('by', 'string', 'x')] })), 'notes on its properties');
  assert.equal(told([[], { label: 'robot' }], [[]]), 'label: robot → person');
  assert.equal(told([[], { from: 'a', to: 'b' }], [[], { from: 'b', to: 'a' }]), 'connects other vertices');
});

test('a removed vertex counts the edges that went with it', () => {
  const map = (...els) => new Map(els.map((x) => [x.key, x]));
  const v = (key) => ({ key, label: 'p', props: [] });
  const e = (key, from, to) => ({ key, label: 'l', from, to, props: [] });
  const before = { vertices: map(v('a'), v('b')), edges: map(e('x', 'a', 'b'), e('loop', 'a', 'a')) };
  const { vertices, edges } = compare(before, { vertices: map(v('b')), edges: map() });
  assert.deepEqual([vertices.map(describe), edges], [['removed, with 2 edges'], []]);
});
