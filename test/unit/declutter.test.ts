import { test } from 'vitest';
import assert from 'node:assert/strict';
import { countCovered, declutter, spread, type Link, type Spot } from '../../web/src/graph/declutter.ts';

const point = (x: number, y: number): Spot => ({ x, y });

test('a vertex in the middle of an edge moves off it', () => {
  const [a, b, c] = [point(0, 0), point(200, 0), point(100, 0)];
  declutter([a, b, c], [[a, b]]);
  assert.equal(countCovered([a, b, c], [[a, b]]), 0);
});

test('it says how much larger it made the whole', () => {
  assert.equal(declutter([point(0, 0), point(200, 0)], []), 1);
  const p = Array.from({ length: 24 }, (_, i) => point((i * 7919) % 211, (i * 104729) % 199));
  const links: Link[] = p.flatMap((a, i) => [1, 5].map((step) => [a, p[(i * step + step) % 24] as Spot] as const));
  const grown = declutter(p, links);
  assert.ok(grown >= 1 && grown < 1.6, String(grown));
});

test('a layout that is already clear is left alone', () => {
  const [a, b, c] = [point(0, 0), point(200, 0), point(100, 150)];
  const p = [a, b, c];
  const before = structuredClone(p);
  declutter(p, [[a, b], [b, c], [c, c]]);
  assert.deepEqual(p, before);
});

test('vertices in one spot, and no edges at all, are fine', () => {
  declutter([], []);
  const [a, b, c] = [point(5, 5), point(5, 5), point(5, 5)];
  const p = [a, b, c];
  declutter(p, [[a, b]]);
  assert.ok(p.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y)));
});

test('random sparse graphs end up with few covered edges, and never more than before', () => {
  let seed = 1;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let before = 0;
  let after = 0;
  for (let run = 0; run < 30; run++) {
    const p = Array.from({ length: 25 }, () => point(random() * 700, random() * 700));
    const any = () => p[Math.floor(random() * 25)] as Spot;
    const links: Link[] = Array.from({ length: 30 }, () => [any(), any()]);
    const was = countCovered(p, links);
    declutter(p, links);
    const is = countCovered(p, links);
    assert.ok(is <= was, `${was} became ${is}`);
    before += was;
    after += is;
  }
  assert.ok(after < before / 10, `${before} became ${after}`);
});

test('spreading a pile leaves hardly any overlap', () => {
  const p = Array.from({ length: 400 }, (_, i) => point((i * 7919) % 211, (i * 104729) % 199));
  spread(p);
  let close = 0;
  p.forEach((a, i) => p.slice(i + 1).forEach((b) => { if (Math.hypot(a.x - b.x, a.y - b.y) < 30) close++; }));
  assert.ok(close < 10, `${close} pairs overlap`);
});

test('spreading an already spaced grid leaves it alone', () => {
  const p = Array.from({ length: 100 }, (_, i) => point((i % 10) * 100, Math.floor(i / 10) * 100));
  const before = structuredClone(p);
  spread(p);
  assert.deepEqual(p, before);
});
