import { beforeEach, expect, test } from 'vitest';
import { remember, remembered, rememberedGrowth, short } from '../../web/src/graph/memory.ts';
import { state, toEdge, toVertex } from '../../web/src/model/state.ts';
import type { Point, VKey, Vertex } from '../../web/src/model/types.ts';

const id = (n: number) => ({ t: 'int', v: String(n) }) as const;
const people = (count: number, label = 'person') => Array.from({ length: count }, (_, i) => toVertex({ id: id(i), label, props: [] }));

function load(vertices: Vertex[], edges: number) {
  state.vertices = new Map(vertices.map((v) => [v.key, v]));
  state.edges = new Map(Array.from({ length: edges }, (_, i) => toEdge({ id: id(i), label: 'knows', out: id(0), in: id(1), props: [] })).map((e) => [e.key, e]));
}

const at = (vertices: Vertex[]) => { const m = new Map<VKey, Point>(vertices.map((v, i) => [v.key, { x: i * 10.4, y: -i }])); return (key: VKey) => m.get(key); };

beforeEach(() => {
  localStorage.clear();
  state.info = { ...state.info, url: 'ws://one', source: 'g' };
  load(people(20), 20);
  remember(at(people(20)));
});

test('the next visit has the places of the last one, in whole pixels', () => {
  const known = remembered(people(20));
  expect(known.size).toBe(20);
  expect(known.get('v:int:3')).toEqual({ x: 31, y: -3 });
});

test('a few new vertices do not matter, many do', () => {
  expect(remembered(people(22)).size).toBe(20);
  expect(remembered(people(30)).size).toBe(0);
});

test('another graph with the same ids gets no places', () => {
  expect(remembered(people(20, 'airport')).size, 'other labels').toBe(0);
  load(people(20), 60);
  expect(remembered(people(20)).size, 'many more edges').toBe(0);
  load(people(20), 20);
  state.info = { ...state.info, source: 'other' };
  expect(remembered(people(20)).size, 'another source').toBe(0);
});

test('what is not on the canvas keeps the place it had', () => {
  const all = people(20);
  remember((key) => (key === 'v:int:0' ? { x: 500, y: 500 } : undefined)); // the others are hidden
  expect(remembered(all).get('v:int:0')).toEqual({ x: 500, y: 500 });
  expect(remembered(all).get('v:int:3')).toEqual({ x: 31, y: -3 });
});

test('how much larger the layout was made is kept with its places', () => {
  expect(rememberedGrowth()).toBe(1);
  remember(at(people(20)), 1.3);
  expect(rememberedGrowth()).toBe(1.3);
  state.info = { ...state.info, source: 'other' };
  expect(rememberedGrowth(), 'another graph').toBe(1);
});

test('no ids or labels are written down', () => {
  const secret = [toVertex({ id: { t: 'string', v: 'ada@example.com' }, label: 'patient', props: [] })];
  load(secret, 0);
  remember(() => ({ x: 1, y: 2 }));
  expect(remembered(secret).size).toBe(1);
  const written = Array.from({ length: localStorage.length }, (_, i) => localStorage.getItem(localStorage.key(i) ?? '')).join('\n');
  expect(written).toContain('"at"');
  expect(written).not.toMatch(/ada|patient|ws:/);
});

test('storage that is full or broken is no error', () => {
  localStorage.setItem('gt.places', '{"graph":');
  expect(remembered(people(20)).size).toBe(0);
});

test('short tells many keys apart', () => {
  expect(new Set(Array.from({ length: 50_000 }, (_, i) => short(`v:long:${i}\nperson`))).size).toBe(50_000);
});
