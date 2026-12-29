// The view that is open: what of the graph the server is asked for.
import { canvasOnly, emit, mine, openView, save, saved, state, type Open } from './state.ts';
import { select } from './scope.ts';
import { tryOut } from './own.ts';
import { refresh, startAnew } from './sync.ts';
import { ApiError } from '../lib/api.ts';
import { messageOf, toast } from '../lib/dom.ts';
import type { View } from '../api.gen.ts';

const first = (v: View, own = false): Open => ({ view: v.name, range: v.ranges?.[0] ?? null, ...(own && { mine: true }) });

/** Settles which view is open once the server has said which there are. Returns whether what was asked for before still holds. */
export function settleOpen() {
  const { open, info: { views } } = state;
  const [start] = views;
  if (!start) return true; // the server has not said
  if (open.view === '*') { state.open = first(start); return true; }
  const v = open.mine && !mine().length ? undefined : openView();
  if (v && (open.range === null ? !v.ranges?.length : v.ranges?.includes(open.range))) return true;
  state.open = v ? first(v, open.mine) : first(start); // the operator changed it, or took it away
  return false;
}

/** Settles it again after the server said more: it was not there at first, or came back with other views. */
export function settleAgain() {
  const before = state.open.view;
  if (settleOpen() && before === state.open.view) return;
  void load(state.open);
}

/** Opens a view, with its first range if it does not have the one asked for. */
export const openNamed = (name: string, own: boolean, range: string | null = null) => {
  const v = (own ? mine() : state.info.views).find((x) => x.name === name);
  return v && go({ ...first(v, own), ...(range && v.ranges?.includes(range) && { range }) });
};

export const openRange = (range: string) => go({ ...state.open, range });

const refused = () => state.error instanceof ApiError && state.error.status >= 400 && state.error.status < 500;

async function go(next: Open) {
  const before = state.open;
  if (await load(next)) { if (!canvasOnly) save('open', next); return; }
  if (!refused()) return;
  toast(messageOf(state.error), 'error'); // the view has a mistake, so stay where we were
  await load(before);
}

async function load(open: Open) {
  state.open = open;
  Object.assign(state, { opening: true, steps: [], visible: null, extra: new Set() });
  select([]);
  startAnew();
  emit('open');
  emit('busy', openView()?.whole ? 'Loading the graph…' : `Opening ${open.view}…`);
  const ok = await refresh({ full: true, quiet: true });
  if (state.open === open) state.opening = false; // else another one is on its way
  emit('visible', { refit: true });
  return ok;
}

/** Keeps a view in this browser, in place of the one called was, and opens it, after telling kept. Returns what is wrong with it, if that is why not. */
export async function keepView(v: View, was = v.name, kept?: () => void): Promise<string | null> {
  const next = first(v, true);
  try { await tryOut(v); } catch (e) { return messageOf(e); } // before the page turns to it
  const others = saved<View[]>('views', []).filter((x) => x.name !== was && x.name !== v.name); // another tab may have saved some
  state.mine = [...others, v].sort((a, b) => a.name.localeCompare(b.name));
  save('views', state.mine);
  kept?.();
  await go(next);
  return null;
}

/** Forgets a view of this browser, and if it was open, opens what a page opens with. */
export async function forgetView(name: string) {
  state.mine = saved<View[]>('views', []).filter((v) => v.name !== name);
  save('views', state.mine);
  const [start] = state.info.views;
  if (start && state.open.mine && state.open.view === name) await go(first(start)); else emit('open');
}

/** Whether anything was done by hand to what the view gives. */
export const changedByHand = () => state.visible !== null || state.extra.size > 0 || state.hidden.size > 0 || state.prefs.hideUnconnected;
