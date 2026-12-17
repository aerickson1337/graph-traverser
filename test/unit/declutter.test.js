import { test } from 'vitest';
import assert from 'node:assert/strict';
import { countCovered, declutter, spread } from '../../web/js/graph/declutter.js';

const point = (x, y) => ({ x, y });

test('a vertex in the middle of an edge moves off it', () => {
  const [a, b, c] = [point(0, 0), point(200, 0), point(100, 0)];
  declutter([a, b, c], [[a, b]]);
  assert.equal(countCovered([a, b, c], [[a, b]]), 0);
});

test('a layout that is already clear is left alone', () => {
  const p = [point(0, 0), point(200, 0), point(100, 150)];
  const before = structuredClone(p);
  declutter(p, [[p[0], p[1]], [p[1], p[2]], [p[2], p[2]]]);
  assert.deepEqual(p, before);
});

test('vertices in one spot, and no edges at all, are fine', () => {
  declutter([], []);
  const p = [point(5, 5), point(5, 5), point(5, 5)];
  declutter(p, [[p[0], p[1]]]);
  assert.ok(p.every((q) => Number.isFinite(q.x) && Number.isFinite(q.y)));
});

test('random sparse graphs end up with few covered edges, and never more than before', () => {
  let seed = 1;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  let before = 0;
  let after = 0;
  for (let run = 0; run < 30; run++) {
    const p = Array.from({ length: 25 }, () => point(random() * 700, random() * 700));
    const links = Array.from({ length: 30 }, () => [p[Math.floor(random() * 25)], p[Math.floor(random() * 25)]]);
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
