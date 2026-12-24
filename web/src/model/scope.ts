// What is selected, and which part of the graph is on screen.
import { element, emit, isVertex, setView, state } from './state.ts';
import { alsoShow, idsOf, latest, settle, showsAll, take, type Step } from './steps.ts';
import { fetchMore, letGo } from './sync.ts';
import { Superseded } from '../lib/dom.ts';
import type { Edge, Key, VKey } from './types.ts';
import type { Value } from '../api.gen.ts';

export function select(keys: Key[], { reveal = false } = {}) {
  state.selection = keys.filter((k) => element(k));
  if (reveal && state.visible) {
    const { visible } = state;
    alsoShow([...new Set(state.selection.flatMap(endsOf))].filter((k) => !visible.has(k)));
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

/** A step that is about to be taken, and may have to load something first. */
export interface Start {
  brought: VKey[]; // what it loaded so far
  still: () => boolean; // whether nothing has replaced the canvas since
}

let turn = 0;

/** Has loads that are under way for the canvas come to nothing. */
export const interrupt = () => { turn++; };

export function before(brought: VKey[] = []): Start {
  const [{ open }, from, its] = [state, latest(), turn];
  return { brought, still: () => state.open === open && latest() === from && turn === its };
}

/** Ends work that something newer has replaced. */
export function goOn({ still }: Start) { if (!still()) throw new Superseded(); }

/** Loads vertices as a part of a step, so that Back takes them away again. Returns whether not all neighbors came. */
export async function bring(start: Start, wanted: Value[], around?: Value) {
  const { cut, fresh } = await fetchMore(wanted, around, start.still);
  start.brought.push(...fresh);
  return cut;
}

/** Shows only these vertices, or all with null. Back returns to what was shown before. */
export function showOnly(keys: Iterable<VKey> | null, { brought } = before(), as?: Pick<Step, 'how' | 'what' | 'sure'>) {
  const list = [...keys ?? []];
  take({ how: keys ? 'show' : 'all', what: idsOf(list), ...as, keys: list, brought });
  emit('visible', { refit: true });
}

/** Takes a step that only adds to the canvas, if it does. */
export function added({ brought }: Start, step: Pick<Step, 'how' | 'what' | 'keys' | 'sure'>) {
  const size = () => state.visible?.size ?? 0;
  const had = size();
  const { steps } = state;
  take({ ...step, small: true, brought, ...(step.how === 'with' && !showsAll() && { aside: 'ours' }) }); // that is for the table, and the canvas stays as it is
  if (brought.length || size() > had) emit('visible');
  else { state.steps = steps; settle(); }
}

const lastOne = () => state.steps.findLastIndex(({ aside }) => !aside);

export const canGoBack = () => lastOne() >= 0;

/** Shows again what was shown before the last step, without what has gone from the graph since. */
export async function goBack() {
  const step = state.steps[lastOne()];
  if (!step) return;
  if (step.taken?.length) await fetchMore(step.taken, undefined, () => state.steps[lastOne()] === step);
  const gone = state.steps.slice(lastOne());
  state.steps = state.steps.slice(0, lastOne());
  letGo(gone.flatMap(({ brought }) => brought ?? []));
  settle();
  emit('visible', { refit: !step.small });
  const now = latest();
  if (now?.unfinished) await finish(now);
}

/** Shows all that the graph or the open view gives, without what was added to that. */
export function startOver() {
  interrupt();
  const taken = idsOf(state.extra);
  if (!state.visible && !taken.length) { emit('visible', { slow: true }); return; }
  letGo([...state.extra]);
  take({ how: 'all', what: [], keys: [], taken });
  emit('visible', { refit: true });
}

/** Adds the neighbors of a vertex. Returns whether not all of them came. */
export async function expand(key: VKey, start = before()) {
  const v = element(key);
  if (!v) return false;
  const cut = state.partial ? await bring(start, [], v.id) : false;
  added(start, { how: 'expand', what: [v.id], keys: [key, ...neighbors(key)] });
  return cut;
}

/** Loads the neighbors for a step that shows a vertex with them. */
async function finish(step: Step) {
  const [key] = step.keys;
  const v = key && element(key);
  if (!v) return false;
  const near = () => { step.keys = [key, ...neighbors(key)]; settle(); emit('visible', { refit: true }); };
  step.unfinished = state.partial;
  try {
    const cut = state.partial && await bring(before(step.brought), [], v.id);
    step.unfinished = false;
    near();
    return cut;
  } catch (e) { if (!(e instanceof Superseded)) near(); throw e; }
}

/** Goes to the graph and shows only a vertex with its neighbors, or an edge with its ends. */
export async function explore(key: Key, { brought } = before()) {
  const el = element(key);
  setView('graph');
  if (!el) { showOnly(null); return false; }
  const step = take({ how: isVertex(key) ? 'id' : 'edge', what: [el.id], keys: endsOf(key), brought }); // before asking for more, so the rest is not drawn just to go again
  if (isVertex(key) && state.partial) emit('busy', 'Loading neighbors…');
  const cut = isVertex(key) && await finish(step); // which draws it, once: each time would be a layout
  if (!isVertex(key)) emit('visible', { refit: true });
  if (!element(key)) { showOnly(null); return false; }
  select([key]);
  return cut;
}

export function hide(keys: VKey[]) {
  if (!keys.length) return;
  take({ how: 'hide', what: idsOf(keys), keys, small: true });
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
