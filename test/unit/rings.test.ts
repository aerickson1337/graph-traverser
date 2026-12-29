import { test } from 'vitest';
import assert from 'node:assert/strict';
import { rings, spaced } from '../../web/src/graph/rings.ts';

type Edge = [string, string];

const TURN = 2 * Math.PI;
const names = (edges: Edge[]) => [...new Set(edges.flat())];
const lay = (edges: Edge[], root = 'r', more: string[] = []) => rings([...names(edges), ...more], edges, root);
const at = (points: Map<string, { x: number; y: number }>, id: string) => { const p = points.get(id); assert.ok(p, id); return p; };
const far = (points: Map<string, { x: number; y: number }>, id: string) => Math.hypot(at(points, id).x, at(points, id).y);
const between = (points: Map<string, { x: number; y: number }>, a: string, b: string) => Math.hypot(at(points, a).x - at(points, b).x, at(points, a).y - at(points, b).y);

/** How many pairs of edges cross. */
function crossings(points: Map<string, { x: number; y: number }>, edges: Edge[]) {
  const side = (a: string, b: string, c: string) => { const [p, q, r] = [at(points, a), at(points, b), at(points, c)]; return Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)); };
  let n = 0;
  edges.forEach(([a, b], i) => { for (const [c, d] of edges.slice(0, i)) if (new Set([a, b, c, d]).size === 4 && side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0) n++; });
  return n;
}

const spokes = (n: number): Edge[] => Array.from({ length: n }, (_, i) => ['r', `a${i}`]);

test('each step from the middle is a ring', () => {
  const p = lay([['r', 'a'], ['b', 'r'], ['b', 'c'], ['c', 'd']]);
  assert.equal(far(p, 'r'), 0);
  assert.ok(Math.abs(far(p, 'a') - far(p, 'b')) < 1e-6);
  assert.ok(far(p, 'b') < far(p, 'c') && far(p, 'c') < far(p, 'd'));
});

test('what is further out is next to what it is joined to', () => {
  const edges: Edge[] = [...spokes(24), ['a5', 'x'], ['a17', 'y'], ['z', 'a11']];
  const p = lay(edges);
  for (const [a, b] of [['a5', 'x'], ['a17', 'y'], ['a11', 'z']] as Edge[]) assert.ok(between(p, a, b) < 140, `${a} and ${b} are ${between(p, a, b)} apart`);
  assert.equal(crossings(p, edges), 0);
});

test('those that share a neighbor come next to each other', () => {
  const edges: Edge[] = [...spokes(20), ['a2', 'x'], ['a12', 'x'], ['a7', 'y'], ['a18', 'y']]; // from opposite sides
  assert.equal(crossings(lay(edges), edges), 0);
});

test('a tree has no crossings', () => {
  const edges: Edge[] = [...spokes(9), ...Array.from({ length: 27 }, (_, i): Edge => [`a${i % 9}`, `b${i}`]), ...Array.from({ length: 20 }, (_, i): Edge => [`b${(i * 5) % 27}`, `c${i}`])];
  assert.equal(crossings(lay(edges), edges), 0);
});

test('one with more around it than fits next to it has few', () => {
  const edges: Edge[] = [...spokes(9), ...Array.from({ length: 30 }, (_, i): Edge => [`a${[1, 1, 1, 4, 7][i % 5]}`, `b${i}`])]; // 18 of 30 on one
  assert.ok(crossings(lay(edges), edges) <= 3);
});

test('no two are on top of each other', () => {
  const crowd: Edge[] = [...spokes(3), ...Array.from({ length: 90 }, (_, i): Edge => ['a0', `b${i}`])]; // all want one place
  const p = lay(crowd, 'r', ['alone', 'alone too']);
  const ids = [...p.keys()];
  ids.forEach((a, i) => { for (const b of ids.slice(0, i)) assert.ok(between(p, a, b) > 60, `${a} and ${b}`); });
});

test('odd graphs have a place for everything', () => {
  for (const [edges, more] of [[[], ['r']], [[], ['r', 'a', 'b']], [[['r', 'r']], []], [[['r', 'a'], ['a', 'r'], ['a', 'a']], []], [[['a', 'b']], ['r']]] as [Edge[], string[]][]) {
    const p = lay(edges, 'r', more);
    assert.equal(p.size, new Set([...names(edges), ...more]).size);
    for (const { x, y } of p.values()) assert.ok(Number.isFinite(x) && Number.isFinite(y));
  }
});

test('the same graph gives the same picture', () => {
  const edges: Edge[] = [...spokes(12), ['a1', 'x'], ['a9', 'x'], ['x', 'y']];
  assert.deepEqual(lay(edges), lay(edges));
});

test('directions that are far enough apart stay', () => {
  assert.deepEqual(spaced([0.5, 2, 4], 0.3).map((a) => Math.round((a % TURN) * 1000) / 1000), [0.5, 2, 4]);
});

test('directions too close make room, around where they were', () => {
  for (const wanted of [[1, 1, 1], [0, 0.01, 6.27], [0, 1, 2, 3, 3, 3, 3, 4, 5, 6]]) {
    const got = spaced(wanted, 0.4);
    const sorted = got.map((a) => ((a % TURN) + TURN) % TURN).sort((a, b) => a - b);
    sorted.forEach((a, i) => { const next = sorted[i + 1] ?? (sorted[0] ?? 0) + TURN; assert.ok(next - a > 0.4 - 1e-6, `${wanted.join()}: ${sorted.join()}`); });
  }
  const middle = spaced([1, 1, 1], 0.4);
  assert.ok(Math.abs((middle[1] ?? 0) - 1) < 1e-6);
});
