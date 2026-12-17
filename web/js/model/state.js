// What the browser knows, and how parts of the page hear that it changed.
import { keyOf } from '../lib/value.js';
import { History } from './history.js';

// Viewers of different graphs may share an address, each below a path of its own.
const stored = (k) => `gt.${location.pathname.replace(/^\/(index\.html)?$/, '')}${k}`;

export const saved = (k, fallback) => { try { return JSON.parse(localStorage.getItem(stored(k))) ?? fallback; } catch { return fallback; } };

export const save = (k, v) => localStorage.setItem(stored(k), JSON.stringify(v));

export const state = {
  info: { url: '', readOnly: false, console: 'off', source: 'g', limit: 0, neighbors: 0, connected: false },
  vertices: new Map(), // key -> {key, id, label, props}
  edges: new Map(), // key -> {key, id, label, out, in, from, to, props}; from and to are vertex keys
  loaded: false,
  edgesCut: false, // there are too many edges to load them all
  partial: false, // the graph is larger than the limit, so only a part is here
  visible: null, // Set of vertex keys on the canvas, or null for all
  hidden: new Set(), // labels switched off, as "v:person" or "e:knows"
  selection: [], // keys, vertices and edges mixed
  view: 'graph',
  error: null,
  prefs: { autoArrange: false, hideUnconnected: false, labels: 'auto', ...saved('prefs', {}) },
  history: new History(),
  working: false, // while an import or the like of ours is under way
  drafts: new Map(), // key -> unsaved form
};

const listeners = [];

export const on = (fn) => listeners.push(fn);

export const emit = (what, detail) => listeners.forEach((fn) => fn(what, detail));

// Vertex and edge ids can be equal, so keys say which is which.
export const vKey = (id) => `v:${keyOf(id)}`;

export const eKey = (id) => `e:${keyOf(id)}`;

export const isVertex = (key) => key.startsWith('v:');

export const element = (key) => (isVertex(key) ? state.vertices : state.edges).get(key);

export const toVertex = (v) => ({ ...v, key: vKey(v.id) });

export const toEdge = (e) => ({ ...e, key: eKey(e.id), from: vKey(e.out), to: vKey(e.in) });

export function setPref(name, value) {
  state.prefs[name] = value;
  save('prefs', state.prefs);
  emit('labels');
  emit('visible');
}

export function setView(view) { state.view = view; emit('view'); }
