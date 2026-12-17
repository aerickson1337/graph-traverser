import assert from 'node:assert/strict';
import { test } from 'vitest';
import { compare, joined } from '../../web/js/model/diff.js';

const map = (...els) => new Map(els.map((el) => [el.key, el]));
const v = (key, label = 'person', props = []) => ({ key, label, props });
const e = (key, from, to, label = 'knows') => ({ key, label, from, to, props: [] });
const graph = (vertices, edges = []) => ({ vertices: map(...vertices), edges: map(...edges) });
const brief = (list) => list.map((c) => `${c.what} ${c.key}`);

test('what stays the same is the same object, and no news', () => {
  const before = graph([v('a')], [e('x', 'a', 'a')]);
  const after = structuredClone(before);
  assert.deepEqual(compare(before, after), { vertices: [], edges: [] });
  assert.equal(after.vertices.get('a'), before.vertices.get('a'));
  assert.equal(after.edges.get('x'), before.edges.get('x'));
});

test('added, changed and removed', () => {
  const before = graph([v('a'), v('b'), v('c')]);
  const after = graph([v('a'), v('b', 'person', [{ key: 'n', value: { t: 'int', v: '1' } }]), v('d')]);
  assert.deepEqual(brief(compare(before, after).vertices), ['changed b', 'added d', 'removed c']);
});

test('another type of the same number is a change', () => {
  const n = (t) => graph([v('a', 'p', [{ key: 'n', value: { t, v: '1' } }])]);
  assert.deepEqual(brief(compare(n('int'), n('long')).vertices), ['changed a']);
});

test('an id that was used again for something else is a change', () => {
  const before = graph([v('a'), v('b')], [e('x', 'a', 'b')]);
  const after = graph([v('a', 'robot'), v('b')], [e('x', 'b', 'a')]);
  const found = compare(before, after);
  assert.deepEqual([brief(found.vertices), brief(found.edges)], [['changed a'], ['changed x']]);
  assert.equal(after.vertices.get('a').label, 'robot');
});

test('edges that went with their vertex are not listed', () => {
  const before = graph([v('a'), v('b'), v('c')], [e('x', 'a', 'b'), e('y', 'b', 'c')]);
  const after = graph([v('b'), v('c')]);
  const found = compare(before, after);
  assert.deepEqual([brief(found.vertices), brief(found.edges)], [['removed a'], ['removed y']]);
});

test('a narrowed view takes in new neighbors and nothing else', () => {
  const before = graph([v('a'), v('b'), v('c')]);
  const after = graph([v('a'), v('c'), v('d'), v('e')], [e('x', 'd', 'a'), e('y', 'c', 'a')]);
  assert.deepEqual([...joined(new Set(['a', 'b']), before, after)].sort(), ['a', 'd']);
});
