// Searching for everything that fits, and the searches that were saved.
import { element, emit, isVertex, save, saved, setView, state } from './state.ts';
import { endsOf, select, showOnly } from './scope.ts';
import { findRemote } from './remote.ts';
import { added, before, bring, type Step } from './scope.ts';
import { isEmpty, matches, parse } from './query.ts';
import type { Query } from '../api.gen.ts';
import type { Element } from './types.ts';

export const searches = saved<string[]>('searches', []);

export function keep(text: string) {
  const known = searches.indexOf(text);
  if (known >= 0) searches.splice(known, 1);
  searches.unshift(text);
  save('searches', searches);
  emit('searches');
}

export function forget(text: string) {
  searches.splice(searches.indexOf(text), 1);
  save('searches', searches);
  emit('searches');
}

/** The loaded elements that fit. */
export function findLoaded(query: Query): Element[] {
  if (isEmpty(query)) return [];
  return [...state.vertices.values(), ...state.edges.values()].filter((el) => matches(el, query));
}

/** Everything that matches, loading what was not loaded yet. */
async function gather(typed: string, step: Step) {
  let found = findLoaded(parse(typed));
  if (state.partial || state.edgesCut) {
    const more = (await findRemote(typed)).filter((el) => !element(el.key));
    if (more.length) await bring(step, more.flatMap((el) => ('out' in el ? [el.out, el.in] : [el.id])));
    // The search may have met a name that was not known, and then the words mean something else.
    found = [...new Set([...findLoaded(parse(typed)), ...more.flatMap((el) => element(el.key) ?? [])])];
  }
  return found;
}

/** Loads everything that matches, for the table. */
export async function loadFound(typed: string) {
  const step = before(true);
  await gather(typed, step);
  added(step);
}

/** Shows only what fits on the graph, and the ends of edges that do. Returns how many elements fit. */
export async function showFound(typed: string) {
  const step = before();
  const found = await gather(typed, step);
  if (!found.length) return 0;
  for (const el of found) state.hidden.delete(`${isVertex(el.key) ? 'v' : 'e'}:${el.label}`);
  const ends = new Set(found.flatMap((el) => endsOf(el.key)));
  for (const k of ends) state.hidden.delete(`v:${element(k)?.label}`);
  setView('graph');
  emit('labels');
  select([]);
  showOnly(ends, step);
  if (found.length <= 500) select(found.map((el) => el.key));
  return found.length;
}
