// Pages of the viewer without a browser around them, on a stand-in for the server.
import { expect, vi } from 'vitest';
import { edge, standIn, vertex, type Graph, type Stub } from '../support/stub.js';
import type { EKey, VKey } from '../../web/src/model/types.ts';

const INDEX = Object.values(import.meta.glob<string>('../../web/index.html', { query: '?raw', import: 'default', eager: true }))[0] ?? '';

let server: ReturnType<typeof standIn>;
let copied = '';

/** What the pages have asked the server for, since the graph was set up. */
export let calls: string[] = [];

const held = new Map<string, Promise<undefined>[]>();

/** Requests that fail, by name, as when there is no connection. */
export const failing = new Set<string>();

/** Holds back the answer to the next request of that name for which none is held yet. Returns what lets it go. */
export function hold(name: string) {
  const { promise, resolve } = Promise.withResolvers<undefined>();
  held.set(name, [...held.get(name) ?? [], promise]);
  return () => { resolve(undefined); };
}

/** Has the pages from now on look at this graph. Returns it, to change it behind their backs. */
export function serve(graph: Stub): Graph {
  server = standIn(graph);
  calls = [];
  held.clear();
  failing.clear();
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t: string) => { copied = t; return Promise.resolve(); } } });
  vi.stubGlobal('fetch', (path: string, init: { body?: string }) => {
    const url = new URL(path, 'http://x/');
    const name = url.pathname.replace('/api/', '').replace('api/', '');
    calls.push(name);
    if (failing.has(name)) return Promise.reject(new TypeError('Failed to fetch'));
    const answer = server.api[name]?.(init.body ? JSON.parse(init.body) as object : Object.fromEntries(url.searchParams));
    const response = new Response(JSON.stringify(answer ?? { error: `there is no ${name}` }), { status: answer?.status ?? (answer ? 200 : 404) });
    return (held.get(name)?.shift() ?? Promise.resolve()).then(() => response);
  });
  return server.graph;
}

/** Opens a page in a browser that has never seen this viewer, as main.ts does it. */
export async function open(hash = '') {
  localStorage.clear();
  vi.resetModules();
  document.body.replaceChildren(...new DOMParser().parseFromString(INDEX.replace(/<script[\s\S]*?<\/script>|<link[^>]*>/g, ''), 'text/html').body.childNodes);
  history.replaceState(null, '', `/${hash}`);
  const [{ state, ...rest }, scope, find, links, sync, opening, reach, search, { post }] = await Promise.all([import('../../web/src/model/state.ts'), import('../../web/src/model/scope.ts'),
    import('../../web/src/model/find.ts'), import('../../web/src/top/links.ts'), import('../../web/src/model/sync.ts'), import('../../web/src/model/open.ts'),
    import('../../web/src/graph/reach.ts'), import('../../web/src/top/search.ts'), import('../../web/src/lib/api.ts')]);
  links.startWithLinked();
  const asked = sync.askFirst();
  await sync.loadInfo(asked.info);
  const still = opening.settleOpen();
  await sync.refresh(still ? { asked: asked.graph } : {});
  await links.follow();
  const page = {
    state, ...rest, ...scope, ...find, ...links, ...sync, ...opening, ...reach, choose: search.choose,
    /** Turns a label on or off, as the pane on the left does. */
    toggle(label: string) {
      if (!state.hidden.delete(label)) state.hidden.add(label);
      rest.emit('labels');
      rest.emit('visible');
    },
    /** The Reset of main.ts. */
    reset() {
      state.hidden.clear();
      if (state.prefs.hideUnconnected) rest.setPref('hideUnconnected', false); else rest.emit('labels');
      scope.startOver();
    },
    /** Makes a vertex in the graph, as the form for it does. */
    make: (label: string) => post('vertex', { label, props: [] }),
    /** Opens a link in this page, whatever it shows. */
    async paste(link: string) { history.replaceState(null, '', `/${link}`); await links.follow(); },
    /** What comes after the # of the link that Share copies, or nothing if it refuses. */
    link() {
      copied = '';
      links.share();
      return copied && new URL(copied).hash;
    },
    /** All that a person sees, with the exact ids. */
    seen() {
      const { vertices, edges } = scope.shown();
      const on = [...vertices, ...edges].map((el) => el.key).filter((k) => state.selection.includes(k));
      return { view: state.open.view, range: state.open.range, vertices: vertices.map((v) => v.key).sort(), edges: edges.map((e) => e.key).sort(), hidden: [...state.hidden].sort(),
        unconnected: state.prefs.hideUnconnected, selected: on.sort() };
    },
  };
  return page;
}

export type Page = Awaited<ReturnType<typeof open>>;

/** The errors that the page shows. */
export const errors = () => [...document.querySelectorAll('.toast.error span')].map((t) => t.textContent);

/** Opens the link of a page elsewhere, and in pages that show something else already. */
export async function check(page: Page) {
  const [link, seen] = [page.link(), page.seen()];
  expect(errors()).toEqual([]);
  const fresh = await open(link);
  expect(errors(), link).toEqual([]);
  expect(fresh.seen(), link).toEqual(seen);
  expect(fresh.link(), 'the link of the link').toBe(link);
  expect(location.hash, 'the address keeps it').toBe(link);
  const used = await open();
  const [one, two] = used.state.vertices.keys();
  if (one) await used.widen(one);
  if (two) await used.focus(two); // on a part of a graph, it has more than others now
  used.toggle('v:person');
  used.toggle('e:knows');
  used.hide([...used.state.vertices.keys()].slice(0, 1));
  used.select([...used.state.vertices.keys()].slice(-1));
  await used.paste(link);
  expect(used.seen(), `${link} in a page that shows something else`).toEqual(seen);
  await used.paste(link);
  expect(used.seen(), `${link} once more`).toEqual(seen);
  return link;
}

/* a graph to try things on */

/** The key of a vertex with a number or a text as its id. */
export const v = (id: string | number) => `v:${typeof id === 'number' ? 'int' : 'string'}:${id}` as VKey;
export const e = (id: string | number) => `e:${typeof id === 'number' ? 'int' : 'string'}:${id}` as EKey;

export const people = (): Stub => ({
  vertices: [vertex(1, 'person', { name: 'Ada' }), vertex(2, 'person', { name: 'Ben' }), vertex(3, 'person', { name: 'Cy' }), vertex(4, 'team', { name: 'Core' }), vertex(5, 'team', { name: 'Edge' }), vertex(6, 'person', { name: 'Dee' })],
  edges: [edge(1, 1, 'knows', 2), edge(2, 2, 'knows', 3), edge(3, 1, 'member of', 4), edge(4, 3, 'member of', 5), edge(5, 3, 'knows', 3), edge(6, 1, 'likes', 2)], // 5 is a loop, and 1 and 6 are side by side
});

export const large = (): Stub => ({ ...people(), limit: 2 }); // of which a page loads two vertices
