// Tests of the whole thing: the real binary, on a real Gremlin Server. Each one
// EMPTIES the graph at GRAPH_TRAVERSER_TEST_URL.
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { test as base, expect } from '@playwright/test';
import { plain } from '../../web/src/lib/value.ts';
import { App } from './app.js';

export { expect };

const BINARY = new URL('../../.build/graph-traverser', import.meta.url).pathname;
const EMBED = new URL('../../.build/embed', import.meta.url).pathname;

const freePort = () => new Promise((resolve) => {
  const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

/** Starts a viewer and returns its address and a way to stop it. */
const viewer = (url, ...flags) => start(BINARY, ['-url', url, '-allow-host', 'gt.test', '-caption', 'name', ...flags]);

/**
 * Starts examples/embed: the viewer inside another program, under /tools/graph/,
 * where a cookie named role says what each user may do.
 */
export const embedded = () => start(EMBED, ['-url', process.env.GRAPH_TRAVERSER_TEST_URL]);

async function start(binary, args) {
  const port = await freePort();
  const child = spawn(binary, [...args, '-listen', `127.0.0.1:${port}`], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    try { if ((await fetch(`http://127.0.0.1:${port}/healthz`)).ok) break; } catch { /* not up yet */ }
    await new Promise((r) => { setTimeout(r, 50); });
  }
  return { port, address: `http://gt.test:${port}`, stop: () => child.kill() };
}

export const test = base.extend({
  main: [async ({}, use) => { // eslint-disable-line no-empty-pattern -- Playwright reads the fixtures from the braces
    const url = process.env.GRAPH_TRAVERSER_TEST_URL;
    if (!url) throw new Error('Set GRAPH_TRAVERSER_TEST_URL to a Gremlin Server whose graph may be emptied.');
    const v = await viewer(url);
    await use(v);
    v.stop();
  }, { scope: 'worker' }],

  /** Asks the database itself, so that a test does not have to believe the screen. */
  gremlin: async ({ main }, use) => {
    const ask = async (query) => {
      const res = await fetch(`http://127.0.0.1:${main.port}/api/console`, { method: 'POST', body: JSON.stringify({ query }) });
      const out = await res.json();
      if (!res.ok) throw new Error(`${query}: ${out.error}`);
      return out.items.map(plain);
    };
    await ask('g.V().drop().iterate()');
    await use(ask);
  },

  app: async ({ page, gremlin }, use) => {
    const app = new App(page);
    await use(app);
    expect(gremlin && app.errors).toEqual([]);
  },

  /** Starts another viewer on the same graph, with more flags. */
  another: async ({ main }, use) => {
    const all = [];
    await use(async (...flags) => { const v = await viewer(process.env.GRAPH_TRAVERSER_TEST_URL, ...flags); all.push(v); return v; });
    expect(main).toBeTruthy();
    all.forEach((v) => v.stop());
  },
});

/** Two teams and the people in them: enough to look around in. */
export const TEAMS = `
  ada = g.addV('person').property('name', 'Ada').property('age', 41).property('joined', new Date(1700000000000L)).next()
  ben = g.addV('person').property('name', 'Ben').property('age', 9).next()
  cy = g.addV('person').property('name', 'Cy').property('age', 100).next()
  core = g.addV('team').property('name', 'Core').property('budget', 12.5d).next()
  g.V(ada.id()).addE('knows').to(__.V(ben.id())).property('since', 2019).property('how', 'chess club').iterate()
  g.V(ben.id()).addE('knows').to(__.V(cy.id())).property('since', 2021).iterate()
  g.V(ada.id()).addE('member_of').to(__.V(core.id())).iterate()
  g.V(ben.id()).addE('member_of').to(__.V(core.id())).iterate()`;
