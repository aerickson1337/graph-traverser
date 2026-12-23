// Views of one's own, which this browser keeps and the server has to be told about.
import { openView, state } from './state.ts';
import { ApiError, getGraph, post } from '../lib/api.ts';
import type { View } from '../api.gen.ts';

const ids = new WeakMap<View, string>(); // what the server calls each

/**
 * Asks for something of what is open. The server has to hear first what a view of
 * our own is, and once more if it forgot, as it does when no one looked for a while.
 */
export async function ofOpen<T>(ask: (open: { view: string; range: string }) => Promise<T>): Promise<T> {
  const { view, range, mine } = state.open;
  const its = mine && openView();
  if (!its) return ask({ view, range: range ?? '' });
  const id = ids.get(its);
  if (id) {
    try { return await ask({ view: id, range: range ?? '' }); } catch (e) { if (!(e instanceof ApiError && e.status === 404)) throw e; }
  }
  return ask({ view: await tell(its), range: range ?? '' });
}

async function tell(v: View) {
  const { id } = await post('view', v);
  ids.set(v, id);
  return id;
}

/** Reads what a view gives, and throws if there is something wrong with it. */
export const tryOut = async (v: View, range = v.ranges?.[0] ?? '') => getGraph(null, { view: await tell(v), range });
