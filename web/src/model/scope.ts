// What is selected, and which part of the graph is on screen.
import { element, emit, isVertex, setView, state } from './state.ts';
import { fetchMore } from './sync.ts';
import type { Edge, Key, VKey } from './types.ts';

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

// What was shown before each change of what is shown, newest last, for Back.
// A small step added or hid a few vertices, and left the rest where it was.
const earlier: { visible: Set<VKey> | null; small: boolean }[] = [];

function remember({ small = false } = {}) {
  earlier.push({ visible: state.visible && new Set(state.visible), small });
  if (earlier.length > 50) earlier.shift();
}

const put = (keys: Iterable<VKey> | null, refit = true) => { state.visible = keys === null ? null : new Set(keys); emit('visible', { refit }); };

/** Shows only these vertices, or all with null. Back returns to what was shown before. */
export function showOnly(keys: Iterable<VKey> | null) { remember(); put(keys); }

export const canGoBack = () => earlier.length > 0;

/** Shows again what was shown before the last change, without what has gone from the graph since. */
export function goBack() {
  const step = earlier.pop();
  if (!step) return;
  put(step.visible && [...step.visible].filter((k) => state.vertices.has(k)), !step.small);
}

/** Adds the neighbors of a vertex. Returns whether not all of them came. */
export async function expand(key: VKey) {
  const v = element(key);
  let cut = false;
  if (state.partial && v) cut = await fetchMore([], v.id);
  const { visible } = state;
  const more = visible ? [...neighbors(key)].filter((k) => !visible.has(k)) : [];
  if (more.length) {
    remember({ small: true });
    for (const k of more) visible?.add(k);
  }
  if (visible) emit('visible');
  return cut;
}

/** Goes to the graph and shows only a vertex with its neighbors, or an edge with its ends. */
export async function explore(key: Key) {
  const el = element(key);
  setView('graph');
  remember();
  let cut = false;
  if (isVertex(key) && state.partial && el) {
    state.visible = new Set([key]); // before asking, so the rest is not drawn just to go again
    emit('busy', 'Loading neighbors…');
    try { cut = await fetchMore([], el.id); } catch (e) { put([key, ...neighbors(key)]); throw e; }
  }
  if (!element(key)) { put(null); return false; }
  put(isVertex(key) ? [key, ...neighbors(key)] : endsOf(key));
  select([key]);
  return cut;
}

export function hide(keys: VKey[]) {
  if (!keys.length) return;
  remember({ small: true });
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
  const before = vertices.length;
  if (state.prefs.hideUnconnected) {
    // Selected vertices stay, so a new one does not vanish before it is connected.
    const keep = new Set<Key>([...state.selection, ...edges.flatMap((e) => (e.from === e.to ? [] : [e.from, e.to]))]);
    vertices = vertices.filter((v) => keep.has(v.key));
  }
  const left = new Set(vertices.map((v) => v.key));
  return { vertices, edges: edges.filter((e) => left.has(e.from) && left.has(e.to)), unconnected: before - vertices.length };
}
