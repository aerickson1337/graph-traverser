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

/** Reads the graph again. quiet does not point out on the canvas what is different. */
export async function refresh({ quiet = false, full = false } = {}) {
  for (;;) {
    const started = epoch;
    const known = state.partial && !full; // a large graph: look only at what is loaded
    let res;
    try {
      res = known ? await postText('subgraph', { ids: loadedIds() }) : await getText('graph');
    } catch (e) {
      error(e);
      return false;
    }
    if (started !== epoch) continue;
    const wasDown = state.error !== null;
    const since = state.history.look(Date.now(), wasDown ? 'no connection' : 'not watching');
    state.error = null;
    if (res.text !== lastText || full) {
      take(res.data, { known, quiet: quiet || !state.loaded, since });
      lastText = res.text;
    }
    if (wasDown || !state.info.url) loadInfo();
    else emit('status');
    return true;
  }
}

function take(snap, { known, quiet, since }) {
  const other = state.partial && !known; // another part of a large graph, so a difference says nothing
  if (!known) state.partial = snap.truncated;
  merge(snap, { quiet, since, record: state.loaded && !other && (!quiet || state.working), cut: !known && state.partial });
}

const byKey = (list) => new Map(list.map((el) => [el.key, el]));

function merge(snap, { quiet = true, record = false, since, cut = false } = {}) {
  const next = { vertices: byKey(snap.vertices.map(toVertex)), edges: byKey(snap.edges.map(toEdge)) };
  const found = compare(state, next);
  // Which edges make the cut can differ each time, so a difference says nothing.
  const changes = [...found.vertices, ...(snap.edgesCut || state.edgesCut ? [] : found.edges)]
    .filter((c) => !cut || c.what !== 'removed'); // what is missing may only not have fit
  for (const c of changes) if (c.what === 'removed') c.name = nameOf(c.key); // while it is still known
  // New vertices join a narrowed view only if something in it connects to them.
  if (state.visible) state.visible = joined(state.visible, state, next);
  Object.assign(state, next, { edgesCut: snap.edgesCut, loaded: true });
  if (record) note(changes, { you: state.working, since });
  pruneSelection();
  emit('data', quiet ? [] : changes);
}

/** Puts changes in the history, with the names they have now. */
function note(changes, how) {
  if (!changes.length) return;
  state.history.add(Date.now(), changes.map((c) => ({ ...c, name: c.name ?? nameOf(c.key) })), how);
  emit('history');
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
  merge(snap);
  return snap.truncated;
}

/** Searches the whole graph. Edges come with a title, since their ends may not be loaded. */
export async function findRemote(text) {
  const found = await post('search', { text });
  const ends = new Map(found.ends.map(toVertex).map((v) => [v.key, caption(v)]));
  return [...found.vertices.map(toVertex), ...found.edges.map(toEdge).map((e) => ({ ...e, title: edgeTitle(ends.get(e.from), e.label, ends.get(e.to)) }))];
}

const OURS = { you: true };

function touch() { epoch++; lastText = null; }

export function putVertex(v, at) {
  touch();
  const x = toVertex(v);
  const before = state.vertices.get(x.key);
  state.vertices = new Map(state.vertices).set(x.key, x);
  state.visible?.add(x.key);
  note([{ what: before ? 'changed' : 'added', key: x.key, label: x.label, before, after: x }], OURS);
  emit('data', at ? [{ what: 'placed', key: x.key, at }] : []);
  return x.key;
}

export function putEdge(e) {
  touch();
  const x = toEdge(e);
  const before = state.edges.get(x.key);
  state.edges = new Map(state.edges).set(x.key, x);
  note([{ what: before ? 'changed' : 'added', key: x.key, label: x.label, before, after: x }], OURS);
  emit('data', []);
  return x.key;
}

export function dropElements(keys) {
  touch();
  const gone = new Set(keys);
  const next = { vertices: new Map([...state.vertices].filter(([k]) => !gone.has(k))),
    edges: new Map([...state.edges].filter(([k, e]) => !gone.has(k) && !gone.has(e.from) && !gone.has(e.to))) };
  const found = compare(state, next);
  const changes = [...found.vertices, ...found.edges].map((c) => ({ ...c, name: nameOf(c.key) }));
  Object.assign(state, next);
  note(changes, OURS);
  for (const k of keys) { state.drafts.delete(k); state.visible?.delete(k); }
  pruneSelection();
  emit('data', []);
}
