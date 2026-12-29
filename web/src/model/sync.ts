// Keeps the state in step with the graph: reads, and the results of our own writes.
import { element, emit, introduced, inView, state, toEdge, toVertex, used, vKey, type Placed } from './state.ts';
import { alsoShow, settle } from './steps.ts';
import { nameOf } from './look.ts';
import { compare, joined, type Loaded } from './diff.ts';
import { ofOpen } from './own.ts';
import { get, getGraph, getPart, post } from '../lib/api.ts';
import { Superseded } from '../lib/dom.ts';
import type * as api from '../api.gen.ts';
import type { Change, Key, Point, Value, VKey } from './types.ts';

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
  const asked = { info: get('info'), graph: ofOpen((open) => getGraph(null, open)) };
  for (const p of Object.values(asked)) p.catch(() => undefined); // who waits for it later hears of it
  return asked;
}

export async function loadInfo(asked = get('info')) {
  try {
    state.info = used(await asked);
    state.error = state.info.connected ? null : new Error(state.info.error);
  } catch (e) { error(e); return; }
  emit('status');
}

const loadedIds = () => [...state.vertices.values()].map((v) => v.id);

const extraIds = () => [...state.extra].flatMap((k) => state.vertices.get(k)?.id ?? []);

let holding: AbortController | null = null; // the look that the server may hold for long
let anew = false; // whether the next look is at something else, so that a difference is not news

/** Forgets what was asked for before: from here on the page looks at something else. */
export function startAnew() { touch(); anew = true; holding?.abort(); }

/** Something was added by hand to what the view gives, so what the server holds for us is no longer all we look at. */
function beyondView() { if (inView()) holding?.abort(); }

/** Whether the server watches for us what the page shows, and can hold a look until that changes. */
export const watched = () => (inView() ? state.extra.size === 0 : !state.partial);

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
    const known = !watched() && !full; // look only at what is loaded
    const signal = (holding = new AbortController()).signal;
    let res: Look;
    const sent = Date.now();
    try {
      res = known ? await ofOpen((open) => getPart(inView() ? extraIds() : loadedIds(), lastTag, open)) : await (asked ?? shared(full ? null : lastTag, wait, signal));
    } catch (e) {
      return failed(e, signal, sent);
    }
    asked = undefined;
    await written();
    if (started !== epoch) continue;
    if (still()) looked(res, sent, { known, full, quiet: quiet || !state.loaded });
    return true;
  }
}

/** Takes in what a look gave that was sent at that time. */
function looked(res: Look, sent: number, how: { known: boolean; full: boolean; quiet: boolean }) {
  const wasDown = state.error !== null;
  // A request that the server held was watched by it all along: only the time before it was sent can have gone unseen.
  const since = state.history.look(Date.now(), wasDown ? 'no connection' : 'not watching', sent);
  state.error = null;
  if (res) keep(res, { ...how, since });
  if (wasDown || !introduced()) void loadInfo();
  else emit('status');
}

/** Whether a look that failed did so because we gave it up. Whoever did that looks again, and until then it was watched. */
function failed(e: unknown, signal: AbortSignal, sent: number) {
  if (signal.aborted) state.history.look(Date.now(), 'not watching', sent); else error(e);
  return signal.aborted;
}

/** Asks for what the server watches for everyone who looks at the same. */
async function shared(tag: string | null, wait: number, signal: AbortSignal) {
  state.history.held = wait ? Date.now() : null;
  try { return await ofOpen((open) => getGraph(tag, { ...open, wait, signal })); } finally { state.history.held = null; }
}

/** What a look at the graph gave: null if it is as it was. */
type Look = { data: api.Snapshot; text: string; etag?: string | null } | null;

function keep(res: NonNullable<Look>, { full, ...how }: { known: boolean; full: boolean; quiet: boolean; since: number | undefined }) {
  if (res.text !== lastText || full) take(res.data, how);
  lastText = res.text;
  lastTag = res.etag ?? null;
}

function take(snap: api.Snapshot, { known, quiet, since }: { known: boolean; quiet: boolean; since: number | undefined }) {
  const on = inView();
  const other = anew || (state.partial && !known && !on); // another part of a large graph, so a difference says nothing
  anew = false;
  if (!known) atFirst = new Set(snap.vertices.map((v) => toVertex(v).key));
  if (!known) Object.assign(state, { partial: on || snap.truncated, more: snap.truncated, since: snap.since ?? null });
  addedByHand(known ? snap : null);
  // What is no longer in the view is not here either, and has not been removed.
  merge(snap, { quiet: quiet || other, since, record: state.loaded && !other && (!quiet || state.working), cut: on || (!known && state.partial) });
}

let atFirst = new Set<VKey>(); // what came without asking for more

/** Takes in which vertices of an answer are here only because someone asked for them. */
function addedByHand(snap: api.Snapshot | null) {
  const keys = (snap && state.partial ? snap.vertices : []).map((v) => vKey(v.id));
  state.extra = new Set(inView() ? keys.slice(snap?.inView ?? 0) : keys.filter((k) => !atFirst.has(k)));
}

const byKey = <E extends { key: Key }>(list: E[]) => new Map(list.map((el) => [el.key as E['key'], el]));

interface Merging { quiet?: boolean; record?: boolean; since?: number | undefined; cut?: boolean; asked?: (next: Loaded) => Set<VKey> }

function merge(snap: api.Snapshot, { quiet = true, record = false, since, cut = false, asked }: Merging = {}) {
  const next: Loaded = { vertices: byKey(snap.vertices.map(toVertex)), edges: byKey(snap.edges.map(toEdge)) };
  const found = compare(state, next);
  // Which edges make the cut can differ each time, so a difference says nothing.
  const changes = [...found.vertices, ...(snap.edgesCut || state.edgesCut ? [] : found.edges)]
    .filter((c) => !cut || c.what !== 'removed'); // what is missing may only not have fit
  for (const c of changes) if (c.what === 'removed') c.name = nameOf(c.key); // while it is still known
  // What is new in the graph joins a narrowed canvas if something on it connects to that. What we asked for is a step of its own.
  const { visible } = state;
  const ours = asked?.(next);
  const near = visible ? [...joined(visible, state, next)].filter((k) => !ours?.has(k)) : [];
  Object.assign(state, next, { edgesCut: snap.edgesCut, loaded: true });
  settle();
  alsoShow(near.filter((k) => !state.visible?.has(k)), 'theirs');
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

/**
 * Adds vertices that are not loaded yet, for a graph that is only partly here. Returns which came, and whether
 * not all neighbors did. If still() is false once the answer is here, it is dropped: something newer was done.
 */
export async function fetchMore(wanted: Value[], around: Value | undefined, still: () => boolean): Promise<{ cut: boolean; fresh: VKey[] }> {
  const started = epoch;
  const snap = await ofOpen((open) => post('subgraph', { ids: [...wanted, ...(inView() ? extraIds() : loadedIds())], ...(around && { expand: around }), ...open })) // the first ones are sure to get their edges
    .catch((e: unknown) => { throw still() ? e : new Superseded(); });
  if (!still()) throw new Superseded();
  if (started !== epoch) return fetchMore(wanted, around, still);
  touch(); // a refresh that is under way did not ask for these, and would drop them
  beyondView();
  const had = state.extra;
  addedByHand(snap);
  const center = around && vKey(around);
  merge(snap, { asked: ({ edges }) => new Set([...wanted.map(vKey), ...[...edges.values()].flatMap((e) => (e.from === center || e.to === center ? [e.from, e.to] : []))]) });
  return { cut: snap.truncated, fresh: [...state.extra].filter((k) => !had.has(k)) };
}

const OURS = { you: true };

function touch() { epoch++; lastText = null; lastTag = null; }

export function putVertex(v: api.Vertex, at?: Point) {
  touch();
  const x = toVertex(v);
  const before = state.vertices.get(x.key);
  state.vertices = new Map(state.vertices).set(x.key, x);
  if (state.visible ? !state.visible.has(x.key) : state.partial && !before) alsoShow([x.key]);
  if (state.partial && !before) state.extra = new Set(state.extra).add(x.key); // it stays, also if the view does not have it
  beyondView();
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

/** Takes away what was added by hand to what the view gives. It stays in the graph. */
export function letGo(keys: VKey[]) {
  const gone = new Set(keys.filter((k) => state.extra.has(k)));
  if (!gone.size) return;
  touch();
  state.vertices = new Map([...state.vertices].filter(([k]) => !gone.has(k)));
  state.edges = new Map([...state.edges].filter(([, e]) => !gone.has(e.from) && !gone.has(e.to)));
  state.extra = new Set([...state.extra].filter((k) => !gone.has(k)));
  settle();
  pruneSelection();
  emit('data', []);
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
  for (const k of keys) state.drafts.delete(k);
  settle();
  pruneSelection();
  emit('data', []);
}
