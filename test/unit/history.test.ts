import assert from 'node:assert/strict';
import { test } from 'vitest';
import { BLIND, History, MOST, bins, merged } from '../../web/src/model/history.ts';
import { compare, describe } from '../../web/src/model/diff.ts';
import type { Element, Prop } from '../../web/src/model/types.ts';
import { change, edge, graph, prop, vertex } from './fixtures.ts';

const el = (props: Prop[], more: Partial<Element> = {}) => ({ ...vertex('1'), props, ...more }) as Element;
const told = (before: Parameters<typeof el>, after: Parameters<typeof el>) => describe({ what: 'changed', key: 'v:1', label: 'person', before: el(...before), after: el(...after) });

test('a long time without a look is a gap, and a short one is not', () => {
  const h = new History();
  assert.equal(h.look(1000, 'not watching'), undefined);
  assert.equal(h.look(1000 + BLIND, 'not watching'), undefined);
  assert.equal(h.look(2001 + 2 * BLIND, 'no connection'), 1000 + BLIND);
  assert.deepEqual(h.gaps, [{ from: 1000 + BLIND, to: 2001 + 2 * BLIND, why: 'no connection' }]);
});

test('a gap shows while it lasts, without being noted twice', () => {
  const h = new History();
  assert.deepEqual(h.gapsUntil(1e9, 'not watching'), []);
  h.look(0, 'not watching');
  assert.equal(h.gapsUntil(BLIND, 'not watching').length, 0);
  assert.deepEqual(h.gapsUntil(BLIND + 1, 'not watching'), [{ from: 0, to: BLIND + 1, why: 'not watching' }]);
  assert.equal(h.gaps.length, 0);
});

test('while the server holds a request, it watches', () => {
  const h = new History();
  h.look(0, 'not watching');
  h.held = 1000;
  assert.deepEqual(h.gapsUntil(BLIND + 5000, 'not watching'), []);
  h.held = null;
  assert.equal(h.gapsUntil(BLIND + 5000, 'not watching').length, 1);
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
  assert.deepEqual(h.entries((c) => c.key === vertex('c').key).map((e) => e.batch.at), [3]);
});

test('one change of too many elements says how many are left out', () => {
  const h = new History();
  h.add(1, Array.from({ length: MOST + 7 }, (_, i) => change(`b${i}`)));
  assert.deepEqual([h.entries().length, h.batches[0]?.more], [MOST, 7]);
});

test('bins count what they cover, and nothing outside of the time asked for', () => {
  const h = new History();
  h.add(5, [change('old')]);
  h.add(100, [change('a', 'added'), change('b', 'added')]);
  h.add(104, [change('c', 'removed')]);
  h.add(200, [change('d')]);
  const got = bins(h.batches, 100, 200, 10).sort((a, b) => a.i - b.i);
  assert.deepEqual(got.map(({ i, added, changed, removed }) => [i, added, changed, removed]), [[0, 2, 0, 1], [9, 0, 1, 0]]);
  assert.equal(got[0]?.batch.at, 104);
});

test('a change is told with the old and the new value', () => {
  assert.equal(told([[prop('age', 'int', '1')]], [[prop('age', 'int', '2')]]), 'age: 1 → 2');
  assert.equal(told([[prop('age', 'int', '1')]], [[prop('age', 'string', '1')]]), 'age: 1 (int) → 1 (string)');
  assert.equal(told([[]], [[prop('age', 'int', '2')]]), 'age added: 2');
  assert.equal(told([[prop('age', 'int', '1')]], [[]]), 'age removed, was 1');
  assert.equal(told([[prop('tag', 'string', 'a')]], [[prop('tag', 'string', 'a'), prop('tag', 'string', 'b')]]), 'tag: a → a, b');
});

test('a change that no value shows is told as well', () => {
  const p = (more: Partial<Prop>): Parameters<typeof el> => [[prop('age', 'int', '1', more)]];
  assert.equal(told(p({ id: { t: 'int', v: '1' } }), p({ id: { t: 'int', v: '2' } })), 'written again, with the same values');
  assert.equal(told(p({}), p({ meta: [prop('by', 'string', 'x')] })), 'notes on its properties');
  assert.equal(told([[], { label: 'robot' }], [[]]), 'label: robot → person');
  assert.equal(told([[], edge('1', 'a', 'b')], [[], edge('1', 'b', 'a')]), 'connects other vertices');
});

test('a removed vertex counts the edges that went with it', () => {
  const before = graph([vertex('a'), vertex('b')], [edge('x', 'a', 'b'), edge('loop', 'a', 'a')]);
  const { vertices, edges } = compare(before, graph([vertex('b')]));
  assert.deepEqual([vertices.map(describe), edges], [['removed, with 2 edges'], []]);
});

test('a request the server held for a long time is no gap: it was watching', () => {
  const h = new History();
  h.look(1000, 'not watching');
  assert.equal(h.look(1000 + 25_000, 'not watching', 1000 + 500), undefined, 'held for 25 s, sent at once');
  assert.deepEqual(h.gaps, []);
  assert.equal(h.look(60_000, 'not watching', 26_000 + BLIND + 1), 26_000, 'sent long after the last answer');
  assert.deepEqual(h.gaps, [{ from: 26_000, to: 26_000 + BLIND + 1, why: 'not watching' }]);
});

test('gaps close together are drawn as one, which says how many it is', () => {
  const gaps = [{ from: 0, to: 20, why: 'not watching' }, { from: 25, to: 40, why: 'not watching' }, { from: 44, to: 60, why: 'no connection' }, { from: 200, to: 230, why: 'no connection' }];
  assert.deepEqual(merged(gaps, 10), [{ from: 0, to: 60, why: 'not watching', n: 3 }, { from: 200, to: 230, why: 'no connection', n: 1 }]);
  assert.equal(gaps[0]?.to, 20, 'the history itself is left as it was');
});
