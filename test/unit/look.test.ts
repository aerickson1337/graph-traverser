import { beforeEach, expect, test } from 'vitest';
import { free, styleOf } from '../../web/src/model/look.ts';
import { state } from '../../web/src/model/state.ts';

beforeEach(() => { state.info.colors = {}; });

test('a label has the color that it is given, and the rest keep one of the viewer\'s', () => {
  const before = styleOf('order').color;
  state.info.colors = { customer: '#fa0' };
  expect(styleOf('customer').color).toBe('#fa0');
  expect(styleOf('order').color).toBe(before);
});

test('no other label looks like one with a color of its own', () => {
  const blue = styleOf('order').color;
  state.info.colors = { customer: blue };
  for (const label of ['order', 'product', 'a', 'b', 'c', 'd', 'e', 'f', 'g']) expect(styleOf(label).color).not.toBe(blue);
});

test('a label named as something that every object has is a label like any', () => {
  expect(styleOf('constructor').color).toMatch(/^#/);
});

test('when all colors are taken, they are shared', () => {
  expect(free(['#112233', '#ffffff'], ['#123', '#fff'])).toHaveLength(2);
  expect(free(['#112233', '#ffffff'], ['#123'])).toEqual(['#ffffff']);
});
