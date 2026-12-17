// Keeps the state in step with the graph: reads, and the results of our own writes.
import { element, emit, state, toEdge, toVertex } from './state.js';
import { caption, edgeTitle, nameOf } from './look.js';
import { compare, joined } from './diff.js';
import { get, getText, post, postText } from '../lib/api.js';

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

const byKey = (list) => new Map(list.map((el) => [el.key, el]));

function merge(snap, quiet) {
  const next = { vertices: byKey(snap.vertices.map(toVertex)), edges: byKey(snap.edges.map(toEdge)) };
  const found = compare(state, next);
  // Which edges make the cut can differ each time, so a difference says nothing.
  const changes = [...found.vertices, ...(snap.edgesCut || state.edgesCut ? [] : found.edges)];
  for (const c of changes) if (c.what === 'removed') c.name = nameOf(c.key); // while it is still known
  // New vertices join a narrowed view only if something in it connects to them.
  if (state.visible) state.visible = joined(state.visible, state, next);
  Object.assign(state, next, { edgesCut: snap.edgesCut, loaded: true });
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
