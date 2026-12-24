// Random things done to a canvas of a random graph, in any order. Whatever comes of it, a link
// has to show the same. When it does not, this looks for the fewest steps that go wrong.
//   WALKS=5000 WALKS_FROM=90000 npx vitest run canvas-walks    more of them, with other graphs
import { expect, test } from 'vitest';
import { show } from '../../web/src/lib/value.ts';
import { edge, vertex, type Stub } from '../support/stub.js';
import type { Value, VKey } from '../../web/src/model/types.ts';
import { check, open, serve, type Page } from './pages.ts';

/** Numbers that look random and are the same each time. */
const random = (seed: number) => () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

type Step = [how: keyof typeof STEPS, a: number, b: number];

const some = <T>(list: Iterable<T>, at: number): T | undefined => { const all = [...list]; return all[Math.floor(at * all.length)]; };

/** What a person can do. The two numbers from 0 to 1 say to what. */
const STEPS = {
  focus: (p, a) => { const x = some(p.shown().vertices, a); return x && p.focus(x.key); },
  focusEdge: (p, a) => { const x = some(p.shown().edges, a); return x && p.focus(x.key); },
  expand: (p, a) => { const x = some(p.shown().vertices, a); return x && p.widen(x.key); },
  hide: (p, a, b) => { const { vertices } = p.shown(); const at = Math.floor(a * vertices.length); p.hide(vertices.slice(at, at + 1 + Math.floor(b * 3)).map((x) => x.key)); },
  only: (p, a, b) => { const { vertices } = p.shown(); const at = Math.floor(a * vertices.length); if (vertices.length) p.showOnly(vertices.slice(at, at + 1 + Math.floor(b * 6)).map((x) => x.key)); },
  find: (p, a) => p.showFound(some(SEARCHES, a) ?? ''),
  list: (p, a) => p.loadFound(some(SEARCHES, a) ?? ''),
  choose: (p, a) => { const x = some(world.vertices, a); return x && p.choose(p.toVertex(x)); },
  chooseEdge: (p, a) => { const x = some(world.edges, a); return x && p.choose(p.toEdge(x)); },
  reveal: (p, a) => { const x = some([...p.state.vertices.keys(), ...p.state.edges.keys()], a); if (x) p.select([x], { reveal: true }); },
  select: (p, a, b) => { const { vertices, edges } = p.shown(); const all = [...vertices, ...edges].map((x) => x.key); const at = Math.floor(a * all.length); p.select(all.slice(at, at + Math.floor(b * 4))); },
  all: (p) => p.showOnly(null),
  back: (p) => p.goBack(),
  reset: (p) => p.reset(),
  label: (p, a) => p.toggle(some(LABELS, a) ?? ''),
  unconnected: (p) => p.setPref('hideUnconnected', !p.state.prefs.hideUnconnected),
  make: async (p, a) => p.putVertex(await p.make(some(searched ? ['z'] : ['x', 'y'], a) ?? '')), // a link with a search finds also what is new, which has a test of its own
  delete: async (p, a) => { const x = some(p.shown().vertices, a); if (x && !(p.state.partial && (searched || !p.inView() || p.state.open.view === 'Late'))) { forget(x.id); p.dropElements([x.key]); await p.refresh(); } },
  deleteEdge: (p, a) => { const x = some(p.shown().edges, a); if (x && !p.state.partial) { world.edges = world.edges.filter((y) => show(y.id) !== show(x.id)); p.dropElements([x.key]); } },
  connect: (p, a, b) => { const [x, y] = [some(p.state.vertices.values(), a), some(p.state.vertices.values(), b)]; if (x && y && !p.state.partial) { const its = { ...edge(++newest, 0, 'to', 0), out: x.id, in: y.id }; world.edges.push(its); p.putEdge(its); } },
  rename: (p, a) => { const x = some(world.vertices, a); if (x && !p.state.partial) x.props = vertex(0, '', { name: 'other', ...(a > 0.5 && { kind: 'odd' }) }).props; },
  others: (p, a) => { const x = some(p.state.vertices.values(), a); if (x && !p.state.partial) { const its = vertex(++newest, 'z'); world.vertices.push(its); world.edges.push({ ...edge(newest, 0, 'to', 0), out: its.id, in: x.id }); } },
  view: (p, a) => p.openNamed(some(p.state.info.views, a)?.name ?? '', false),
} satisfies Record<string, (p: Page, a: number, b: number) => unknown>;

const SEARCHES = ['label:x', 'label:y', 'kind:odd', 'label:x kind:odd', 'to', 'label:from', 'n1', '"n 2"', 'nowhere'];
const LABELS = ['v:x', 'v:y', 'e:to', 'e:from'];

let world: ReturnType<typeof serve>;
let searched = false;
let newest = 5000; // the last id that these gave

const forget = (id: Value) => {
  const is = (x: Value) => JSON.stringify(x) === JSON.stringify(id);
  world.vertices = world.vertices.filter((x) => !is(x.id));
  world.edges = world.edges.filter((x) => !is(x.out) && !is(x.in));
};

/** A graph of its own for each seed: small or large, whole or in part, with views or not, and ids of one type or of several. */
function made(seed: number): Stub {
  const next = random(seed);
  const n = 2 + Math.floor(next() * 28);
  const mixed = seed % 4 === 0;
  const id = (i: number) => (mixed && i % 3 === 0 ? String(i - 1) : i); // the text 5 next to the number 5
  const at = () => Math.floor(next() * n);
  const vertices = Array.from({ length: n }, (_, i) => vertex(id(i), i % 3 ? 'x' : 'y', { name: `n${i % 5 ? '' : ' '}${i}`, ...(i % 4 === 1 && { kind: 'odd' }) }));
  const edges = Array.from({ length: Math.floor(next() * n * 1.6) }, (_, i) => edge(i, id(at()), i % 4 ? 'to' : 'from', id(at())));
  const offered: NonNullable<NonNullable<Stub['info']>['views']> = [{ name: 'The y', start: ["g.V().hasLabel('y')"], gives: (g) => g.vertices.filter((x) => x.label === 'y').map((x) => x.id) },
    { name: 'Late', start: ['g.V()'], time: 't', ranges: ['1d', '7d'], gives: (g, range) => g.vertices.slice(0, range === '7d' ? 9 : 3).map((x) => x.id) }, { name: 'All', whole: true }];
  return { vertices, edges, limit: seed % 3 === 1 ? Math.ceil(n / 3) : 2000, hits: 1 + (seed % 5) * 2, info: { views: seed % 3 === 2 ? offered : [{ name: 'Whole graph', whole: true }] } };
}

/** What is not the same in the two pages that an assertion compared. */
function differs(x: Error) {
  const { expected, actual } = x as Error & { expected?: Record<string, unknown>; actual?: Record<string, unknown> };
  if (typeof expected !== 'object' || typeof actual !== 'object') return `${JSON.stringify(expected)} became ${JSON.stringify(actual)}`;
  return Object.keys(expected).filter((k) => JSON.stringify(expected[k]) !== JSON.stringify(actual[k])).map((k) => `${k}: ${JSON.stringify(expected[k])} became ${JSON.stringify(actual[k])}`).join('\n');
}

/** Does steps to a canvas, and returns what is wrong with its link after the last of them, if anything is. */
async function wrong(seed: number, steps: Step[]): Promise<string | null> {
  world = serve(made(seed));
  const page = await open();
  searched = false;
  const canvas = () => [...page.state.visible ?? page.state.vertices.keys()].sort();
  const deed = () => page.state.steps.findLast((s) => !s.aside);
  const before = new Map<unknown, string[]>(); // what was on the canvas before each thing that Back takes back
  for (const [how, a, b] of steps) {
    searched ||= how === 'find' || how === 'list';
    const [was, had] = [canvas(), deed()];
    await STEPS[how](page, a, b);
    if (how !== 'back' && deed() !== had) before.set(deed(), was);
    await page.refresh(); // as a page does every few seconds
  }
  document.querySelector('#toasts')?.replaceChildren(); // such as that nothing matches
  try {
    await check(page);
    while (page.canGoBack()) {
      const [was, now] = [before.get(deed()) ?? [], () => canvas().filter(old)];
      const old = (k: string) => Number(/\d+$/.exec(k)) < 5000; // what is new came whenever it did
      await page.goBack();
      expect(now(), 'Back').toEqual(was.filter((k) => old(k) && page.state.vertices.has(k as VKey)));
    }
    return null;
  } catch (x) { return x instanceof Error ? `${x.message}\n${differs(x)}` : String(x); }
}

/** The fewest of the steps that still go wrong, to have less to think about. */
async function fewest(seed: number, steps: Step[]): Promise<Step[]> {
  for (let i = 0; i < steps.length; i++) {
    const less = steps.toSpliced(i, 1);
    if (await wrong(seed, less).catch(String)) return fewest(seed, less);
  }
  return steps;
}

const WALKS = Number(process.env['WALKS'] ?? 300);
const FROM = Number(process.env['WALKS_FROM'] ?? 1);

test(`${WALKS} random walks`, { timeout: 600_000 }, async () => {
  const names = Object.keys(STEPS) as (keyof typeof STEPS)[];
  for (let seed = FROM; seed < FROM + WALKS; seed++) {
    const next = random(seed * 7919);
    const steps = Array.from({ length: 1 + Math.floor(next() * 9) }, (): Step => [some(names, next()) ?? 'back', next(), next()]);
    if (await wrong(seed, steps)) {
      const less = await fewest(seed, steps);
      throw new Error(`graph ${seed}, after ${less.map(([how, a, b]) => `${how}(${a.toFixed(2)}, ${b.toFixed(2)})`).join(', ')}: ${await wrong(seed, less) ?? ''}`);
    }
  }
});
