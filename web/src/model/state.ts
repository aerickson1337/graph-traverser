// What the browser knows, and how parts of the page hear that it changed.
import type * as api from '../api.gen.ts';
import type { ApiError } from '../lib/api.ts';
import type { Step } from './steps.ts';
import { keyOf } from '../lib/value.ts';
import { History } from './history.ts';
import type { Change, Draft, EKey, Edge, Element, Entry, Key, Point, Prefs, VKey, Vertex, View } from './types.ts';

// Viewers of different graphs may share an address, each below a path of its own.
const stored = (k: string) => `gt.${location.pathname.replace(/^\/(index\.html)?$/, '')}${k}`;

export function saved<T>(k: string, fallback: T): T {
  try { return (JSON.parse(localStorage.getItem(stored(k)) ?? 'null') as T | null) ?? fallback; } catch { return fallback; }
}

export const save = (k: string, v: unknown) => localStorage.setItem(stored(k), JSON.stringify(v));

/** Whether the page is the canvas and nothing around it, for a small frame: ?show=canvas. It takes away, and never gives. */
export const canvasOnly = new URLSearchParams(location.search).get('show') === 'canvas';

const DEFAULTS: Prefs = { autoArrange: false, hideUnconnected: false, arrangement: 'spread', labels: 'auto' };

/** The view that is open, by name, with "*" for the first one there is, and how far back it looks. mine is for one saved in this browser. */
export interface Open { view: string; range: string | null; mine?: boolean }

export const state = {
  info: { url: '', source: 'g', readOnly: false, console: 'off', import: false, generate: false, caption: { keys: [], byLabel: {} }, views: [], limit: 0, neighbors: 0, version: '', hidden: ['export'], colors: {}, connected: false, transactions: false } as api.Info,
  vertices: new Map<VKey, Vertex>(),
  edges: new Map<EKey, Edge>(),
  loaded: false,
  edgesCut: false, // there are too many edges to load them all
  partial: false, // only a part is here: the graph is larger than the limit, or a view is open
  more: false, // there are more vertices than the limit
  since: null as string | null, // how far back the view goes, if the limit cut it short
  open: canvasOnly ? { view: '*', range: null } : saved<Open>('open', { view: '*', range: null }), // what opens in a frame is for its page to say
  opening: false, // what is here is still of the view before
  mine: saved<api.View[]>('views', []), // saved in this browser
  extra: new Set<VKey>(), // vertices that were asked for, beyond what the view or the first part of a large graph gives
  steps: [] as readonly Step[], // what was done to the canvas since the view was opened
  visible: null as Set<VKey> | null, // the vertices on the canvas, or null for all. Only settle() sets it, from the steps
  hidden: new Set<string>(), // labels switched off, as "v:person" or "e:knows"
  selection: [] as Key[], // vertices and edges mixed
  view: 'graph' as View,
  error: null as Error | ApiError | null,
  prefs: { ...DEFAULTS, ...saved<Partial<Prefs>>('prefs', {}) },
  history: new History(),
  working: false, // while an import or the like of ours is under way
  drafts: new Map<Key, Draft>(), // unsaved forms
};

/** What the server says, less what the canvas alone has no place for. */
export const used = (info: api.Info): api.Info => (canvasOnly
  ? { ...info, readOnly: true, console: 'off', import: false, generate: false, hidden: ['table', 'schema', 'history', 'export', 'address'] } : info);

/** Whether this user gets a part of the viewer. */
export const shows = (part: api.Info['hidden'][number]) => !state.info.hidden.includes(part);

/** Whether the server has said what it is. */
export const introduced = () => state.info.limit > 0;

/** The views of one's own that can be opened: they run in the console, so not without it. */
export const mine = () => (state.info.console === 'off' ? [] : state.mine);

/** The view that is open, once the server has said which there are. */
export const openView = () => (state.open.mine ? state.mine : state.info.views).find((v) => v.name === state.open.view);

/** Whether what is open is less than the whole graph. */
export const inView = () => !openView()?.whole;

/** A new vertex at a place on the canvas. */
export interface Placed {
  what: 'placed';
  key: VKey;
  at: Point;
}

/** What each event says, besides that it happened. */
export interface Events {
  status: undefined; // the connection, or what is known about the server
  data: (Change | Placed)[]; // the loaded graph changed, with what to point out
  visible: { refit?: boolean; slow?: boolean } | undefined; // what is on the canvas
  selection: { reveal?: boolean } | undefined;
  labels: undefined; // labels were switched on or off
  captions: undefined;
  searches: undefined;
  open: undefined; // another view was opened
  history: undefined;
  view: undefined;
  theme: undefined;
  dock: undefined;
  panel: undefined; // the pane on the right should be drawn again
  form: undefined; // a form is open in it
  busy: string | null; // what the canvas is busy with
  'new-vertex': { at?: Point; copy?: Element; label?: string } | undefined;
  connect: VKey; // start an edge from this vertex
  'connect-cancel': undefined;
  connected: undefined; // drawing an edge ended
  gone: Entry; // look back at an element that was removed
}

export type Event = keyof Events;

type Listener<K extends Event> = (detail: Events[K], what: K) => void;

const listeners = new Map<Event, Set<Listener<never>>>();

/** Calls fn whenever one of these happens. */
export function on<K extends Event>(what: K | K[], fn: Listener<K>) {
  for (const w of [what].flat() as K[]) {
    const set = listeners.get(w) ?? new Set();
    listeners.set(w, set.add(fn));
  }
}

/** Tells the listeners. Events that say nothing more take no detail. */
export function emit<K extends Event>(what: K, ...[detail]: undefined extends Events[K] ? [Events[K]?] : [Events[K]]) {
  for (const fn of listeners.get(what) ?? []) (fn as Listener<K>)(detail as Events[K], what);
}

export const vKey = (id: api.Value): VKey => `v:${keyOf(id)}`;

export const eKey = (id: api.Value): EKey => `e:${keyOf(id)}`;

export const isVertex = (key: Key): key is VKey => key.startsWith('v:');

export const isEdge = (el: Element): el is Edge => !isVertex(el.key);

export function element(key: VKey): Vertex | undefined;
export function element(key: EKey): Edge | undefined;
export function element(key: Key): Element | undefined;
export function element(key: Key): Element | undefined {
  return isVertex(key) ? state.vertices.get(key) : state.edges.get(key);
}

export const toVertex = (v: api.Vertex): Vertex => ({ ...v, key: vKey(v.id) });

export const toEdge = (e: api.Edge): Edge => ({ ...e, key: eKey(e.id), from: vKey(e.out), to: vKey(e.in) });

const kept = { ...state.prefs }; // without what only a link asked for

export function setPref<K extends keyof Prefs>(name: K, value: Prefs[K]) {
  state.prefs[name] = kept[name] = value;
  save('prefs', kept);
  emit('labels');
  emit('visible');
}

export function setView(view: View) { state.view = view; emit('view'); }
