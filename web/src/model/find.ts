// Searching for everything that fits, and the searches that were saved.
import { element, emit, isVertex, save, saved, setView, state } from './state.ts';
import { endsOf, select, showOnly } from './scope.ts';
import { findRemote } from './remote.ts';
import { added, before, bring, goOn, type Start } from './scope.ts';
import { isEmpty, matches, parse } from './query.ts';
import type { Query } from '../api.gen.ts';
import type { Element, VKey } from './types.ts';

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

/** The vertices of what was found: itself, or the ends of an edge. */
export const endsOfAll = (found: Element[]) => [...new Set(found.flatMap((el) => endsOf(el.key)))];

/**
 * Everything that matches, loading what was not loaded yet. sure are the vertices that the server gave
 * for it, which it does for anyone. Of a large graph those are only the first ones that match, and
 * others are found here because they had been loaded before.
 */
async function gather(typed: string, start: Start): Promise<{ found: Element[]; sure?: ReadonlySet<VKey> }> {
  if (!state.partial && !state.edgesCut) {
    return { found: findLoaded(parse(typed)) };
  }
  const hits = await findRemote(typed);
  goOn(start);
  const more = hits.filter((el) => !element(el.key));
  if (more.length) await bring(start, more.flatMap((el) => ('out' in el ? [el.out, el.in] : [el.id])));
  // The search may have met a name that was not known, and then the words mean something else.
  const found = [...new Set([...findLoaded(parse(typed)), ...more.flatMap((el) => element(el.key) ?? [])])];
  return { found, sure: new Set(hits.flatMap((el) => endsOf(el.key))) };
}

/** Loads everything that matches, for the table. */
export async function loadFound(typed: string) {
  const start = before();
  const { found, sure } = await gather(typed, start);
  added(start, { how: 'with', what: typed, keys: endsOfAll(found), ...(sure && { sure }) });
}

/** Shows only what fits on the graph, and the ends of edges that do. Returns how many elements fit. */
export async function showFound(typed: string) {
  const start = before();
  const { found, sure } = await gather(typed, start);
  if (!found.length) return 0;
  const ends = endsOfAll(found);
  for (const el of found) state.hidden.delete(`${isVertex(el.key) ? 'v' : 'e'}:${el.label}`);
  for (const k of ends) state.hidden.delete(`v:${element(k)?.label}`);
  setView('graph');
  emit('labels');
  select([]);
  showOnly(ends, start, { how: 'find', what: typed, ...(sure && { sure }) });
  if (found.length <= 500) select(found.map((el) => el.key));
  return found.length;
}
