import { test } from 'vitest';
import assert from 'node:assert/strict';
import { fitting } from '../../web/src/graph/labels.ts';

const at = (id: string, x: number, y = 0, w = 40) => ({ id, x, y, w });

test('a label that would cover a more important one is left out', () => {
  assert.deepEqual([...fitting([at('a', 0), at('b', 30), at('c', 60), at('d', 30, 25)])], ['a', 'c', 'd']);
});

test('there is a limit, and the first ones win', () => {
  assert.deepEqual([...fitting([at('a', 0), at('b', 100), at('c', 200)], 2)], ['a', 'b']);
});
