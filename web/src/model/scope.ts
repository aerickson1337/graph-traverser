// What is selected, and which part of the graph is on screen.
import { element, emit, isVertex, setView, state } from './state.ts';
import { fetchMore, letGo } from './sync.ts';
import type { Edge, Key, VKey } from './types.ts';
import type { Value } from '../api.gen.ts';

export function select(keys: Key[], { reveal = false } = {}) {
  state.selection = keys.filter((k) => element(k));
  if (reveal && state.visible) {
    for (const k of state.selection) for (const v of endsOf(k)) state.visible.add(v);
    emit('visible');
  }
  emit('selection', { reveal });
}

/** A vertex itself, or the ends of an edge. */
export function endsOf(key: Key): VKey[] {
  if (isVertex(key)) return [key];
  const e = element(key);
  return e ? [e.from, e.to] : [];
}

export function neighbors(key: VKey) {
  const out = new Set<VKey>();
  for (const e of state.edges.values()) {
    if (e.from === key) out.add(e.to);
    if (e.to === key) out.add(e.from);
  }
  out.delete(key);
  return out;
}

/** For each key, how many of its neighbours are not in the narrowed view. */
export function missingNeighbors(keys: Iterable<VKey>, edges: Iterable<Edge>, visible: Set<VKey>) {
  const linked = new Map<VKey, Set<VKey>>();
  const link = (a: VKey, b: VKey) => {
    if (a === b) return;
    let set = linked.get(a);
    if (!set) linked.set(a, set = new Set());
    set.add(b);
  };
  for (const edge of edges) { link(edge.from, edge.to); link(edge.to, edge.from); }
  const counts = new Map<VKey, number>();
  for (const key of keys) {
    let n = 0;
    for (const other of linked.get(key) ?? []) if (!visible.has(other)) n++;
    counts.set(key, n);
  }
  return counts;
}

/** What was shown before a change of what is shown, for Back. */
export interface Step {
  visible: Set<VKey> | null;
  small: boolean; // it added or hid a few vertices, and left the rest where it was
  brought: VKey[]; // what it added to what the open view gives
  taken: Value[]; // the ids of what it took away of that
}

const earlier: Step[] = []; // newest last

export const back = { clear: () => { earlier.length = 0; } };

/** What is shown now, to go back to from a change that is about to start. */
export const before = (small = false): Step => ({ visible: state.visible && new Set(state.visible), small, brought: [], taken: [] });

function remember(step: Step) {
  earlier.push(step);
  if (earlier.length > 50) earlier.shift();
}

function put(keys: Iterable<VKey> | null, refit = true) { state.visible = keys === null ? null : new Set(keys); emit('visible', { refit }); }

/** Shows only these vertices, or all with null. Back returns to what was shown before, or to an earlier step. */
export function showOnly(keys: Iterable<VKey> | null, step = before()) { remember(step); put(keys); }

/** Loads vertices as a part of a step, so that Back takes them away again. Returns whether not all neighbors came. */
export async function bring(step: Step, wanted: Value[], around?: Value) {
  const had = state.extra;
  const cut = await fetchMore(wanted, around);
  step.brought.push(...[...state.extra].filter((k) => !had.has(k)));
  return cut;
}

/** Ends a step that only added something, if it did. */
export function added(step: Step) {
  if (!step.brought.length && (state.visible?.size ?? 0) <= (step.visible?.size ?? 0)) return;
  remember(step);
  emit('visible');
}

export const canGoBack = () => earlier.length > 0;

/** Shows again what was shown before the last change, without what has gone from the graph since. */
export async function goBack() {
  const step = earlier.pop();
  if (!step) return;
  if (step.taken.length) {
    const { length } = earlier;
    try { await fetchMore(step.taken); } catch (e) { remember(step); throw e; }
    if (earlier.length !== length) return; // something else was done in the meantime
  }
  letGo(step.brought);
  put(step.visible && [...step.visible].filter((k) => state.vertices.has(k)), !step.small);
}

/** Shows all that the graph or the open view gives, without what was added to that. */
export function startOver() {
  const step = before();
  step.taken = [...state.extra].flatMap((k) => state.vertices.get(k)?.id ?? []);
  if (!step.visible && !step.taken.length) { emit('visible', { slow: true }); return; }
  letGo([...state.extra]);
  showOnly(null, step);
}

/** Adds the neighbors of a vertex. Returns whether not all of them came. */
export async function expand(key: VKey) {
  const v = element(key);
  const step = before(true);
  const cut = state.partial && v ? await bring(step, [], v.id) : false;
  if (state.visible) for (const k of neighbors(key)) state.visible.add(k);
  added(step);
  return cut;
}

/** Goes to the graph and shows only a vertex with its neighbors, or an edge with its ends. */
export async function explore(key: Key) {
  const el = element(key);
  setView('graph');
  const step = before();
  remember(step);
  let cut = false;
  if (isVertex(key) && state.partial && el) {
    state.visible = new Set([key]); // before asking, so the rest is not drawn just to go again
    emit('busy', 'Loading neighbors…');
    try { cut = await bring(step, [], el.id); } catch (e) { put([key, ...neighbors(key)]); throw e; }
  }
  if (!element(key)) { put(null); return false; }
  put(isVertex(key) ? [key, ...neighbors(key)] : endsOf(key));
  select([key]);
  return cut;
}

export function hide(keys: VKey[]) {
  if (!keys.length) return;
  remember(before(true));
  const visible = new Set(state.visible ?? state.vertices.keys());
  for (const k of keys) visible.delete(k);
  state.visible = visible;
  state.selection = [];
  emit('visible');
  emit('selection');
}

export function shown() {
  const isOn = (kind: 'v' | 'e', label: string) => !state.hidden.has(`${kind}:${label}`);
  let vertices = [...state.vertices.values()].filter((v) => isOn('v', v.label) && (!state.visible || state.visible.has(v.key)));
  const keys = new Set(vertices.map((v) => v.key));
  const edges = [...state.edges.values()].filter((e) => isOn('e', e.label) && keys.has(e.from) && keys.has(e.to));
  const all = vertices.length;
  if (state.prefs.hideUnconnected) {
    // Selected vertices stay, so a new one does not vanish before it is connected.
    const keep = new Set<Key>([...state.selection, ...edges.flatMap((e) => (e.from === e.to ? [] : [e.from, e.to]))]);
    vertices = vertices.filter((v) => keep.has(v.key));
  }
  const left = new Set(vertices.map((v) => v.key));
  return { vertices, edges: edges.filter((e) => left.has(e.from) && left.has(e.to)), unconnected: all - vertices.length };
}
