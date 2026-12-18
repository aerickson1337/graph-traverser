import assert from 'node:assert/strict';
import { test } from 'vitest';
import { compare, joined } from '../../web/src/model/diff.ts';
import type { Change, EKey, VKey } from '../../web/src/model/types.ts';
import { edge as e, graph, prop, vertex as v } from './fixtures.ts';

const brief = (list: Change[]) => list.map((c) => `${c.what} ${c.key}`);

test('what stays the same is the same object, and no news', () => {
  const before = graph([v('a')], [e('x', 'a', 'a')]);
  const after = structuredClone(before);
  assert.deepEqual(compare(before, after), { vertices: [], edges: [] });
  assert.equal(after.vertices.get('a' as VKey), before.vertices.get('a' as VKey));
  assert.equal(after.edges.get('x' as EKey), before.edges.get('x' as EKey));
});

test('added, changed and removed', () => {
  const before = graph([v('a'), v('b'), v('c')]);
  const after = graph([v('a'), v('b', 'person', [prop('n', 'int', '1')]), v('d')]);
  assert.deepEqual(brief(compare(before, after).vertices), ['changed b', 'added d', 'removed c']);
});

test('another type of the same number is a change', () => {
  const n = (t: string) => graph([v('a', 'p', [prop('n', t, '1')])]);
  assert.deepEqual(brief(compare(n('int'), n('long')).vertices), ['changed a']);
});

test('an id that was used again for something else is a change', () => {
  const before = graph([v('a'), v('b')], [e('x', 'a', 'b')]);
  const after = graph([v('a', 'robot'), v('b')], [e('x', 'b', 'a')]);
  const found = compare(before, after);
  assert.deepEqual([brief(found.vertices), brief(found.edges)], [['changed a'], ['changed x']]);
  assert.equal(after.vertices.get('a' as VKey)?.label, 'robot');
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
  assert.deepEqual([...joined(new Set(['a', 'b'].map((k) => k as VKey)), before, after)].sort(), ['a', 'd']);
});
