// Searching for everything that fits, and the searches that were saved.
import { element, emit, isVertex, save, saved, setView, state } from './state.js';
import { select, showOnly } from './scope.js';
import { fetchMore, findRemote } from './sync.js';
import { isEmpty, matches, parse } from './query.js';

export const searches = saved('searches', []);

export function keep(text) {
  const known = searches.indexOf(text);
  if (known >= 0) searches.splice(known, 1);
  searches.unshift(text);
  save('searches', searches);
  emit('searches');
}

export function forget(text) {
  searches.splice(searches.indexOf(text), 1);
  save('searches', searches);
  emit('searches');
}

/** The loaded elements that fit. */
export function findLoaded(query) {
  if (isEmpty(query)) return [];
  return [...state.vertices.values(), ...state.edges.values()].filter((el) => matches(el, query));
}

/** Shows only what fits on the graph, and the ends of edges that do. Returns how many elements fit. */
export async function showFound(typed) {
  const query = parse(typed);
  let found = findLoaded(query);
  if (state.partial || state.edgesCut) {
    const more = (await findRemote(query)).filter((el) => !element(el.key));
    if (more.length) await fetchMore(more.flatMap((el) => (isVertex(el.key) ? [el.id] : [el.out, el.in])));
    found = [...found, ...more.map((el) => element(el.key)).filter(Boolean)];
  }
  if (!found.length) return 0;
  for (const el of found) state.hidden.delete(`${isVertex(el.key) ? 'v' : 'e'}:${el.label}`);
  const ends = new Set(found.flatMap((el) => (isVertex(el.key) ? [el.key] : [el.from, el.to])));
  for (const k of ends) state.hidden.delete(`v:${element(k).label}`);
  setView('graph');
  emit('labels');
  select([]);
  showOnly(ends);
  if (found.length <= 500) select(found.map((el) => el.key));
  return found.length;
}
