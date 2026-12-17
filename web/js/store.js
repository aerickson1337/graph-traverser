// What the browser knows about the graph, and how that changes.
import { get, getText, postText, post } from './api.js';
import { keyOf, show, same } from './value.js';

const saved = (k, fallback) => { try { return JSON.parse(localStorage.getItem(`gt.${k}`)) ?? fallback; } catch { return fallback; } };
export const save = (k, v) => localStorage.setItem(`gt.${k}`, JSON.stringify(v));
export { saved };

export const state = {
  info: { url: '', readOnly: false, limit: 0, connected: false },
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
  activity: [], // newest first: {what, kind, key, name, label, at}
  drafts: new Map(), // key -> unsaved form
};

const listeners = [];
export const on = (fn) => listeners.push(fn);
export const emit = (what, detail) => listeners.forEach((fn) => fn(what, detail));

// Vertex and edge ids can be equal, so keys say which is which.
const vKey = (id) => `v:${keyOf(id)}`;
const eKey = (id) => `e:${keyOf(id)}`;
export const isVertex = (key) => key.startsWith('v:');
export const element = (key) => (isVertex(key) ? state.vertices : state.edges).get(key);

const toVertex = (v) => ({ ...v, key: vKey(v.id) });
const toEdge = (e) => ({ ...e, key: eKey(e.id), from: vKey(e.out), to: vKey(e.in) });

export function setPref(name, value) {
  state.prefs[name] = value;
  save('prefs', state.prefs);
  emit('labels');
  emit('visible');
}

/* ---- look: color, shape and caption by label ---- */

const COLORS = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
};
const SHAPES = ['ellipse', 'round-rectangle', 'diamond', 'hexagon', 'triangle'];
// Labels keep their look for good: a label that comes or goes must not repaint the rest.
const labelOrder = saved('labels', []);

export function styleOf(label) {
  let i = labelOrder.indexOf(label);
  if (i < 0) {
    i = labelOrder.push(label) - 1;
    save('labels', labelOrder);
  }
  return { color: COLORS[document.documentElement.dataset.theme][i % 8], shape: SHAPES[i % 5] };
}

export const captions = saved('captions', {});
const NAMES = ['name', 'title', 'display_name', 'displayName', 'username', 'email', 'key', 'code', 'slug'];

const shortId = (id) => { const s = show(id); return s.length > 12 ? `${s.slice(0, 8)}…` : s; };

export function caption(v) {
  const wanted = captions[v.label];
  if (wanted === '(id)') return shortId(v.id);
  for (const k of wanted ? [wanted] : NAMES) {
    const p = v.props.find((x) => x.key === k && x.value.v !== '');
    if (p) { const s = show(p.value); return s.length > 28 ? `${s.slice(0, 27)}…` : s; }
  }
  return shortId(v.id);
}

export function nameOf(key) {
  const el = element(key);
  if (!el) return '(gone)';
  if (isVertex(key)) return caption(el);
  return edgeTitle(nameOf(el.from), el.label, nameOf(el.to));
}

const edgeTitle = (from, label, to) => `${from} –${label}→ ${to}`;

/* ---- reading ---- */

let epoch = 0; // goes up with each local write, to discard reads that started before it
let lastText = null;

const error = (e) => { state.error = e; emit('status'); };

export async function loadInfo() {
  try {
    state.info = await get('info');
    state.error = state.info.connected ? null : new Error(state.info.error);
  } catch (e) { state.error = e; }
  emit('status');
}

const loadedIds = () => [...state.vertices.values()].map((v) => v.id);

/** Reads the graph again. quiet leaves the result out of the activity list. */
export async function refresh({ quiet = false, full = false } = {}) {
  for (;;) {
    const started = epoch;
    let res;
    try {
      res = state.partial && !full ? await postText('subgraph', { ids: loadedIds() }) : await getText('graph');
    } catch (e) {
      error(e);
      return false;
    }
    if (started !== epoch) continue;
    const wasDown = state.error !== null;
    state.error = null;
    if (res.text !== lastText || full) {
      if (!state.partial || full) state.partial = res.data.truncated;
      merge(res.data, quiet || !state.loaded);
      lastText = res.text;
    }
    if (wasDown || !state.info.url) loadInfo();
    else emit('status');
    return true;
  }
}

function merge(snap, quiet) {
  const vertices = new Map(snap.vertices.map((v) => { const x = toVertex(v); return [x.key, x]; }));
  const edges = new Map(snap.edges.map((e) => { const x = toEdge(e); return [x.key, x]; }));
  const changes = [];
  const diff = (old, now) => {
    for (const [key, el] of now) {
      const before = old.get(key);
      if (!before) changes.push({ what: 'added', key, label: el.label });
      else if (!same(before.props, el.props)) changes.push({ what: 'changed', key, label: el.label });
      else now.set(key, before); // same object, so views can tell nothing moved
    }
    for (const [key, el] of old) if (!now.has(key)) changes.push({ what: 'removed', key, label: el.label, name: nameOf(key) });
  };
  diff(state.vertices, vertices);
  // Edges that went because their vertex did are not news of their own.
  const gone = new Set(changes.filter((c) => c.what === 'removed').map((c) => c.key));
  const before = changes.length;
  diff(state.edges, edges);
  // Which edges make the cut can differ each time, so a difference says nothing.
  if (snap.edgesCut || state.edgesCut) changes.length = before;
  state.edgesCut = snap.edgesCut;
  for (let i = changes.length - 1; i >= 0; i--) {
    const e = changes[i].what === 'removed' && state.edges.get(changes[i].key);
    if (e && (gone.has(e.from) || gone.has(e.to))) changes.splice(i, 1);
  }
  // New vertices join a narrowed view only if something in it connects to them.
  const fresh = [...vertices.keys()].filter((k) => !state.vertices.has(k));
  state.vertices = vertices;
  state.edges = edges;
  if (state.visible) {
    const isFresh = new Set(fresh);
    const shownBefore = new Set(state.visible);
    for (const e of edges.values()) {
      if (isFresh.has(e.from) && shownBefore.has(e.to)) state.visible.add(e.from);
      if (isFresh.has(e.to) && shownBefore.has(e.from)) state.visible.add(e.to);
    }
    for (const k of state.visible) if (!vertices.has(k)) state.visible.delete(k);
  }
  state.loaded = true;
  if (!quiet && changes.length) {
    const at = new Date();
    state.activity = [...changes.map((c) => ({ ...c, at, name: c.name ?? nameOf(c.key) })), ...state.activity].slice(0, 100);
  }
  pruneSelection();
  emit('data', quiet ? [] : changes);
}

function pruneSelection() {
  const left = state.selection.filter((k) => element(k));
  if (left.length !== state.selection.length) { state.selection = left; emit('selection'); }
}

/** Adds vertices that are not loaded yet, for a graph that is only partly here. */
export async function fetchMore(ids, around) {
  const started = epoch;
  const snap = await post('subgraph', { ids: [...ids, ...loadedIds()], expand: around }); // the first ones are sure to get their edges
  if (started !== epoch) return fetchMore(ids, around);
  touch(); // a refresh that is under way did not ask for these, and would drop them
  merge(snap, true);
  return snap.truncated;
}

/** Searches the whole graph. Edges come with a title, since their ends may not be loaded. */
export async function findRemote(text) {
  const found = await post('search', { text });
  const ends = new Map(found.ends.map(toVertex).map((v) => [v.key, caption(v)]));
  return [...found.vertices.map(toVertex), ...found.edges.map(toEdge).map((e) => ({ ...e, title: edgeTitle(ends.get(e.from), e.label, ends.get(e.to)) }))];
}

/* ---- local writes: shown at once, without waiting for a refresh ---- */

function touch() { epoch++; lastText = null; }

export function putVertex(v, at) {
  touch();
  const x = toVertex(v);
  state.vertices = new Map(state.vertices).set(x.key, x);
  state.visible?.add(x.key);
  emit('data', at ? [{ what: 'placed', key: x.key, at }] : []);
  return x.key;
}

export function putEdge(e) {
  touch();
  const x = toEdge(e);
  state.edges = new Map(state.edges).set(x.key, x);
  emit('data', []);
  return x.key;
}

export function dropElements(keys) {
  touch();
  const gone = new Set(keys);
  state.vertices = new Map([...state.vertices].filter(([k]) => !gone.has(k)));
  state.edges = new Map([...state.edges].filter(([k, e]) => !gone.has(k) && !gone.has(e.from) && !gone.has(e.to)));
  for (const k of keys) { state.drafts.delete(k); state.visible?.delete(k); }
  pruneSelection();
  emit('data', []);
}

/* ---- what is on screen ---- */

export function select(keys, { reveal = false } = {}) {
  state.selection = keys.filter((k) => element(k));
  if (reveal && state.visible) {
    for (const k of state.selection) {
      const el = element(k);
      (isVertex(k) ? [k] : [el.from, el.to]).forEach((v) => state.visible.add(v));
    }
    emit('visible');
  }
  emit('selection', { reveal });
}

export function setView(view) { state.view = view; emit('view'); }

export function neighbors(key) {
  const out = new Set();
  for (const e of state.edges.values()) {
    if (e.from === key) out.add(e.to);
    if (e.to === key) out.add(e.from);
  }
  out.delete(key);
  return out;
}

export function showOnly(keys) { state.visible = keys === null ? null : new Set(keys); emit('visible', { refit: true }); }

export async function expand(key) {
  let cut = false;
  if (state.partial) cut = await fetchMore([], element(key).id);
  if (state.visible) {
    for (const k of neighbors(key)) state.visible.add(k);
    emit('visible');
  }
  return cut;
}

/** Goes to the graph and shows only a vertex with its neighbors, or an edge with its ends. */
export async function explore(key) {
  const el = element(key);
  setView('graph');
  let cut = false;
  if (isVertex(key) && state.partial) {
    state.visible = new Set([key]); // before asking, so the rest is not drawn just to go again
    emit('busy', 'Loading neighbors…');
    try { cut = await fetchMore([], el.id); } catch (e) { showOnly([key, ...neighbors(key)]); throw e; }
  }
  if (!element(key)) { showOnly(null); return false; }
  showOnly(isVertex(key) ? [key, ...neighbors(key)] : [el.from, el.to]);
  select([key]);
  return cut;
}

export function hide(keys) {
  const visible = new Set(state.visible ?? state.vertices.keys());
  for (const k of keys) visible.delete(k);
  state.visible = visible;
  state.selection = [];
  emit('visible');
  emit('selection');
}

export function shown() {
  const isOn = (kind, label) => !state.hidden.has(`${kind}:${label}`);
  let vertices = [...state.vertices.values()].filter((v) => isOn('v', v.label) && (!state.visible || state.visible.has(v.key)));
  const keys = new Set(vertices.map((v) => v.key));
  const edges = [...state.edges.values()].filter((e) => isOn('e', e.label) && keys.has(e.from) && keys.has(e.to));
  const before = vertices.length;
  if (state.prefs.hideUnconnected) {
    // Selected vertices stay, so a new one does not vanish before it is connected.
    const keep = new Set([...state.selection, ...edges.flatMap((e) => (e.from === e.to ? [] : [e.from, e.to]))]);
    vertices = vertices.filter((v) => keep.has(v.key));
  }
  const left = new Set(vertices.map((v) => v.key));
  return { vertices, edges: edges.filter((e) => left.has(e.from) && left.has(e.to)), unconnected: before - vertices.length };
}

export function countLabels(map) {
  const out = new Map();
  for (const el of map.values()) out.set(el.label, (out.get(el.label) ?? 0) + 1);
  return [...out].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Property keys on a label, most common first, with the type each usually has. */
export function keysFor(kind, label) {
  const seen = new Map();
  for (const el of (kind === 'vertex' ? state.vertices : state.edges).values()) {
    if (el.label !== label) continue;
    for (const p of el.props) {
      const k = seen.get(p.key) ?? { key: p.key, n: 0, types: {} };
      k.n++;
      k.types[p.value.t] = (k.types[p.value.t] ?? 0) + 1;
      seen.set(p.key, k);
    }
  }
  return [...seen.values()].sort((a, b) => b.n - a.n)
    .map((k) => ({ key: k.key, type: Object.entries(k.types).sort((a, b) => b[1] - a[1])[0][0] }));
}

const has = (text, q) => text.toLowerCase().includes(q);

/** The property that makes an element match, by its value or else by its name. */
export const matchingProp = (el, q) => el.props.find((p) => has(show(p.value), q)) ?? el.props.find((p) => has(p.key, q));

export function matches(el, q) {
  return el.label.toLowerCase().includes(q) || show(el.id).toLowerCase().includes(q)
    || matchingProp(el, q) !== undefined;
}
