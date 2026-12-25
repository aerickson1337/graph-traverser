// The canvas in the words of a link: the steps that led to it, and what these would get wrong now.
import { eKey, element, state, vKey } from './state.ts';
import { current, idsOf, isAnew, isFirst, type How, type Step, type Told } from './steps.ts';
import { endsOf, neighbors } from './scope.ts';
import { endsOfAll, findLoaded } from './find.ts';
import { parse } from './query.ts';
import { keyOf } from '../lib/value.ts';
import type { Value } from '../api.gen.ts';
import type { VKey } from './types.ts';

/** What a search finds now on any page. */
function matching({ what, sure }: Step) {
  if (typeof what !== 'string') return [];
  const found = findLoaded(parse(what));
  return sure ? found.filter((el) => endsOf(el.key).every((k) => isFirst(k) || sure.has(k))) : found;
}

/** Whether what is selected is what a search selects, for anyone who does it now. */
export function selectsJust(step: Step) {
  const found = matching(step);
  const picked = found.length <= 500 ? found : [];
  return picked.length === state.selection.length && picked.every((el) => state.selection.includes(el.key));
}

/** What a step would give someone who takes it now, or null if there is nothing left to take it with. */
function given(step: Step): VKey[] | null {
  const { how, what, keys } = step;
  if (typeof what === 'string') { const found = endsOfAll(matching(step)); return found.length ? found : null; }
  const [id] = what;
  if (how === 'edge') { const ends = id ? endsOf(eKey(id)) : []; return ends.length ? ends : null; }
  if (how === 'id' || how === 'expand') {
    const key = id && vKey(id);
    return key && element(key) ? [key, ...neighbors(key)] : null;
  }
  return keys.filter((k) => state.vertices.has(k));
}

/** The steps, with those of one kind that follow each other as one. */
function shorter(steps: Told[]): Told[] {
  const out: { how: How; text?: string; ids: Map<string, Value> }[] = [];
  for (const { how, what } of steps) {
    if (!what.length && how !== 'show') continue;
    if (typeof what === 'string') { out.push({ how, text: what, ids: new Map() }); continue; }
    let last = out.at(-1);
    if (last?.how !== how) out.push(last = { how, ids: new Map() });
    for (const id of what) last.ids.set(keyOf(id), id);
  }
  return out.map(({ how, text, ids }) => ({ how, what: text ?? [...ids.values()] }));
}

/**
 * What leads to this canvas. The steps are what was done, and since then things were deleted, renamed or
 * connected. So this takes them again, as the page that opens the link will, and says what differs in the end.
 */
export function retell(): Told[] {
  const now = state.visible ?? new Set(state.vertices.keys());
  let on = new Set([...state.vertices.keys()].filter(isFirst));
  const told: Told[] = [];
  for (const step of current()) {
    const { how, what } = step;
    if (step.aside || how === 'all') continue;
    const keys = given(step);
    if (!keys) {
      if (isAnew(how)) return shorter([{ how: 'show', what: idsOf(now) }]);
      continue;
    }
    const had = on;
    const news = isAnew(how) ? keys : keys.filter((k) => had.has(k) === (how === 'hide'));
    if (!isAnew(how) && !news.length) continue; // it makes no difference any more
    if (isAnew(how)) on = new Set(keys);
    else for (const k of news) { if (how === 'hide') had.delete(k); else had.add(k); } // in place: a copy for each step is slow
    told.push({ how, what: ['show', 'add', 'hide'].includes(how) ? idsOf(news) : what });
  }
  const add = [...now].filter((k) => !on.has(k));
  const hide = [...on].filter((k) => !now.has(k));
  return shorter([...told, { how: 'add', what: idsOf(add) }, { how: 'hide', what: idsOf(hide) }]);
}
