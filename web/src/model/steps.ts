// What was done to the canvas, oldest first. This list alone says what the canvas shows:
// Back takes the last step off it, and a link tells the steps to someone else.
import { state } from './state.ts';
import type { Value } from '../api.gen.ts';
import type { VKey } from './types.ts';

/** What one can do to the canvas. */
export type How = 'all' | 'id' | 'edge' | 'find' | 'show' // everything, an element with what is next to it, what a search finds, just these
  | 'with' | 'add' | 'expand' | 'hide'; // what a search finds is loaded too, these too, their neighbors too, not these

/** These leave nothing of what was there. */
const ANEW: ReadonlySet<How> = new Set<How>(['all', 'id', 'edge', 'find', 'show']);

export const isAnew = (how: How) => ANEW.has(how);

/** What a step did, in the words of a link. */
export interface Told { how: How; what: string | Value[] } // the text of a search, or ids

export interface Step extends Told {
  keys: VKey[]; // the vertices that this gave, or took away
  sure?: ReadonlySet<VKey>; // of a search in a part of a graph: what the server gives for it, whatever was loaded before
  small?: boolean; // it added or hid a few vertices, and left the rest where it was
  aside?: 'ours' | 'theirs'; // nothing that Back stops at: it came along with something else, or from someone else
  unfinished?: boolean; // the neighbors are not here yet, or something newer came before they were
  brought?: VKey[]; // what it loaded in addition to what the graph or the view gives by itself
  taken?: Value[]; // the ids of what it took away of that
}

/** The last step that left nothing of what was there. */
export const latest = () => state.steps.findLast(({ how }) => isAnew(how));

/** The steps that what is on the canvas comes from. */
export const current = () => state.steps.slice(Math.max(0, state.steps.findLastIndex(({ how }) => isAnew(how))));

/** Whether all that is loaded shows, but for what was hidden. */
export const showsAll = () => (latest()?.how ?? 'all') === 'all';

/** Whether every page that opens this graph or view has the vertex, without asking for more. */
export const isFirst = (key: VKey) => !state.extra.has(key);

/** Works out what is on the canvas. Nothing else sets that, so it cannot differ from what the steps say. */
export function settle() {
  let on: Set<VKey> | null = null;
  for (const { how, keys } of current()) {
    if (how === 'all' || how === 'with') continue;
    if (isAnew(how)) on = new Set(keys);
    else if (how === 'hide') { on ??= new Set(state.vertices.keys()); for (const k of keys) on.delete(k); } else if (on) for (const k of keys) on.add(k);
  }
  state.visible = on && new Set([...on].filter((k) => state.vertices.has(k)));
}

export function take(step: Step) {
  state.steps = [...state.steps, step];
  settle();
  return step;
}

/** The ids of those vertices that are loaded. */
export const idsOf = (keys: Iterable<VKey>) => [...keys].flatMap((k) => state.vertices.get(k)?.id ?? []);

/** Has these vertices on the canvas as well, along with something else that happened. */
export function alsoShow(keys: VKey[], aside: 'ours' | 'theirs' = 'ours') {
  if (keys.length) take({ how: 'add', what: idsOf(keys), keys, aside });
}
