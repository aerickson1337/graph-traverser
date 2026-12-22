// Keeps the state in step with the graph: reads, and the results of our own writes.
import { element, emit, isVertex, state, toEdge, toVertex, type Placed } from './state.ts';
import { caption, edgeTitle, nameOf } from './look.ts';
import { forServer, guess, learn, parse } from './query.ts';
import { compare, joined, type Loaded } from './diff.ts';
import { get, getGraph, getPart, post } from '../lib/api.ts';
import type * as api from '../api.gen.ts';
import type { Change, Edge, Key, Point, Value, Vertex } from './types.ts';

let epoch = 0; // goes up with each local write, to discard reads that started before it

const writing = new Set<Promise<unknown>>(); // writes of ours that have not been taken in

/**
 * Does a write of ours and takes in its result. A read that sees the write before
 * its answer is here waits for it, or it would be news from someone else.
 */
export async function own<T>(work: () => Promise<T>): Promise<T> {
  const done = work();
  writing.add(done);
  try { return await done; } finally { writing.delete(done); }
}

const written = async () => { while (writing.size) await Promise.allSettled(writing); };

let lastText: string | null = null;
let lastTag: string | null = null; // of the graph, or the part of it, as the server last sent it

const error = (e: unknown) => { state.error = e instanceof Error ? e : new Error(String(e)); emit('status'); };

/** Asks for all that the page starts with, which can be on its way while the page gets ready. */
export function askFirst() {
  const asked = { info: get('info'), graph: getGraph(null) };
  for (const p of Object.values(asked)) p.catch(() => undefined); // who waits for it later hears of it
  return asked;
}

export async function loadInfo(asked = get('info')) {
  try {
    state.info = await asked;
    state.error = state.info.connected ? null : new Error(state.info.error);
  } catch (e) { error(e); return; }
  emit('status');
}

const loadedIds = () => [...state.vertices.values()].map((v) => v.id);

/**
 * Reads the graph again. quiet does not point out on the canvas what is
 * different. wait lets the server hold the request for that many seconds,
 * until the graph is not as it was; it works for the whole graph only. An
 * answer that comes when still() is false, such as after auto-refresh was
 * turned off, is dropped. asked is a request for the whole graph made before.
 */
export async function refresh({ quiet = false, full = false, wait = 0, still = (): boolean => true, asked = undefined as ReturnType<typeof getGraph> | undefined } = {}) {
  for (;;) {
    const started = epoch;
    const known = state.partial && !full; // a large graph: look only at what is loaded
    let res: Look;
    const sent = Date.now();
    try {
      res = known ? await getPart(loadedIds(), lastTag) : await (asked ?? getGraph(full ? null : lastTag, wait));
    } catch (e) {
      error(e);
      return false;
    }
    asked = undefined;
    await written();
    if (started !== epoch) continue;
    if (!still()) return true;
    const wasDown = state.error !== null;
    // A request that the server held was watched by it all along: only the time before it was sent can have gone unseen.
    const since = state.history.look(Date.now(), wasDown ? 'no connection' : 'not watching', sent);
    state.error = null;
    if (res) keep(res, { known, full, quiet: quiet || !state.loaded, since });
    if (wasDown || !state.info.url) void loadInfo();
    else emit('status');
    return true;
  }
}

/** What a look at the graph gave: null if it is as it was. */
type Look = { data: api.Snapshot; text: string; etag?: string | null } | null;

function keep(res: NonNullable<Look>, { full, ...how }: { known: boolean; full: boolean; quiet: boolean; since: number | undefined }) {
  if (res.text !== lastText || full) take(res.data, how);
  lastText = res.text;
  lastTag = res.etag ?? null;
}

function take(snap: api.Snapshot, { known, quiet, since }: { known: boolean; quiet: boolean; since: number | undefined }) {
  const other = state.partial && !known; // another part of a large graph, so a difference says nothing
  if (!known) state.partial = snap.truncated;
  merge(snap, { quiet, since, record: state.loaded && !other && (!quiet || state.working), cut: !known && state.partial });
}

const byKey = <E extends { key: Key }>(list: E[]) => new Map(list.map((el) => [el.key as E['key'], el]));

interface Merging { quiet?: boolean; record?: boolean; since?: number | undefined; cut?: boolean }

function merge(snap: api.Snapshot, { quiet = true, record = false, since, cut = false }: Merging = {}) {
  const next: Loaded = { vertices: byKey(snap.vertices.map(toVertex)), edges: byKey(snap.edges.map(toEdge)) };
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
function note(changes: Change[], how: { you: boolean; since?: number | undefined }) {
  if (!changes.length) return;
  state.history.add(Date.now(), changes.map((c) => ({ ...c, name: c.name ?? nameOf(c.key) })), how);
  emit('history');
}

function pruneSelection() {
  const left = state.selection.filter((k) => element(k));
  if (left.length !== state.selection.length) { state.selection = left; emit('selection'); }
}

/** Adds vertices that are not loaded yet, for a graph that is only partly here. Returns whether not all neighbors came. */
export async function fetchMore(ids: Value[], around?: Value): Promise<boolean> {
  const started = epoch;
  const snap = await post('subgraph', { ids: [...ids, ...loadedIds()], ...(around && { expand: around }) }); // the first ones are sure to get their edges
  if (started !== epoch) return fetchMore(ids, around);
  touch(); // a refresh that is under way did not ask for these, and would drop them
  merge(snap);
  return snap.truncated;
}

/** An element that was found. Edges have a title, since their ends may not be loaded. */
export type Hit = Vertex | (Edge & { title?: string });

/**
 * Searches the whole graph. A word such as status:packed may name a property that
 * only elements have that are not loaded. So it is looked for as that and as text,
 * and if the graph has the property, it was that.
 */
export async function findRemote(typed: string): Promise<Hit[]> {
  const guessed = guess(typed);
  const [asTerms, asText] = await Promise.all([guessed ? ask(guessed) : [], ask(parse(typed))]);
  if (!guessed || !asTerms.length) return asText;
  learn(guessed, asTerms);
  return asTerms;
}

async function ask(typed: api.Query): Promise<Hit[]> {
  const query = forServer(typed);
  if (!query) return [];
  const found = await post('search', query);
  const ends = new Map(found.ends.map(toVertex).map((v) => [v.key, caption(v)]));
  const title = (e: Edge) => edgeTitle(ends.get(e.from) ?? '?', e.label, ends.get(e.to) ?? '?');
  return [...found.vertices.map(toVertex), ...found.edges.map(toEdge).map((e) => ({ ...e, title: title(e) }))];
}

const OURS = { you: true };

function touch() { epoch++; lastText = null; lastTag = null; }

export function putVertex(v: api.Vertex, at?: Point) {
  touch();
  const x = toVertex(v);
  const before = state.vertices.get(x.key);
  state.vertices = new Map(state.vertices).set(x.key, x);
  state.visible?.add(x.key);
  note([before ? { what: 'changed', key: x.key, label: x.label, before, after: x } : { what: 'added', key: x.key, label: x.label, after: x }], OURS);
  const placed: Placed[] = at ? [{ what: 'placed', key: x.key, at }] : [];
  emit('data', placed);
  return x.key;
}

export function putEdge(e: api.Edge) {
  touch();
  const x = toEdge(e);
  const before = state.edges.get(x.key);
  state.edges = new Map(state.edges).set(x.key, x);
  note([before ? { what: 'changed', key: x.key, label: x.label, before, after: x } : { what: 'added', key: x.key, label: x.label, after: x }], OURS);
  emit('data', []);
  return x.key;
}

export function dropElements(keys: Key[]) {
  touch();
  const gone = new Set<Key>(keys);
  const next: Loaded = { vertices: new Map([...state.vertices].filter(([k]) => !gone.has(k))),
    edges: new Map([...state.edges].filter(([k, e]) => !gone.has(k) && !gone.has(e.from) && !gone.has(e.to))) };
  const found = compare(state, next);
  const changes = [...found.vertices, ...found.edges].map((c) => ({ ...c, name: nameOf(c.key) }));
  Object.assign(state, next);
  note(changes, OURS);
  for (const k of keys) { state.drafts.delete(k); if (isVertex(k)) state.visible?.delete(k); }
  pruneSelection();
  emit('data', []);
}
