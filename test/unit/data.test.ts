import { test } from 'vitest';
import assert from 'node:assert/strict';
import { diffData, type Data } from '../../web/src/graph/data.ts';

const vertex: Data = { id: 'v:int:1', text: 'Ada', color: '#1f74d1', shape: 'ellipse' };

test('unchanged element data needs no patch', () => {
  assert.equal(diffData(vertex, { ...vertex }), null);
});

test('only changed fields are patched', () => {
  assert.deepEqual(diffData(vertex, { ...vertex, text: 'Grace' }), { text: 'Grace' });
});

test('a new element gets all of its data', () => {
  const edge: Data = { id: 'e:int:1', source: 'v:int:1', target: 'v:int:2', text: 'knows' };
  assert.deepEqual(diffData(undefined, edge), edge);
});
