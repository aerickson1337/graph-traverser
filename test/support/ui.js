// Tests of the UI alone, against the stand-in server.
import { test, expect } from '@playwright/test';
import { App } from './app.js';
import { edge, serve, vertex } from './stub.js';

export { expect };

/** Declares a test that gets an App showing graph, and the stand-in server behind it. With open false, the test opens it. */
export function ui(name, { open = true, ...graph }, run) {
  test(name, async ({ page }) => {
    const server = await serve(graph);
    const app = new App(page);
    try {
      if (open) await app.open(`http://gt.test:${server.port}`);
      await run(app, server);
      expect(app.errors).toEqual([]);
    } finally { server.close(); }
  });
}

export const people = () => ({
  vertices: [vertex(1, 'person', { name: 'Ada', salad: 'romaine', bio: 'A long text that needs more than one line. '.repeat(6).trim() }), vertex(2, 'person', { name: 'Ben' }),
    vertex(3, 'person', { name: 'Cy' }), vertex(4, 'team', { name: 'Core' })],
  edges: [edge(10, 1, 'knows', 2, { since: 'spring' }), edge(11, 2, 'knows', 3), edge(12, 1, 'member_of', 4)],
});

/** A tree in which every vertex has eight children. options can set a limit, to load only part of it. */
export function star(size, options) {
  const ids = Array.from({ length: size }, (_, i) => i + 1);
  return { vertices: ids.map((i) => vertex(i, 'node', { name: `n${i}` })), edges: ids.slice(1).map((i) => edge(i, Math.floor(i / 8) + 1, 'to', i)), ...options };
}

/** 1,620 orders that share 3 shippers, 9 employees, 91 customers and 77 products. The hubs make it hard to arrange. */
export function shop() {
  const { vertices } = star(1800);
  const edges = [];
  for (let order = 181; order <= 1800; order++) {
    const pick = (first, count, n) => edges.push(edge(edges.length, order, 'to', first + ((order * 7919 + n * 104729) >> 3) % count));
    pick(1, 3, 1);
    pick(4, 9, 2);
    pick(13, 91, 3);
    pick(104, 77, 4);
    pick(104, 77, 5);
  }
  return { vertices, edges };
}
