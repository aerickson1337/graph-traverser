// Going further into the graph from one element.
import { state } from '../model/state.ts';
import { expand, explore } from '../model/scope.ts';
import { $, oops, toast } from '../lib/dom.ts';
import type { Key, VKey } from '../model/types.ts';

/** Says so if not all neighbors came. */
export const sayCut = (cut: boolean) => { if (cut) toast(`This vertex has a lot of neighbors. Only ${state.info.neighbors} of them were added.`); };

const reach = <K extends Key>(how: (key: K) => Promise<boolean>) => async (key: K) => {
  try {
    sayCut(await how(key));
  } catch (e) { oops(e); }
};

/** Shows only a vertex with its neighbors, or an edge with its ends. */
export const focus = reach<Key>((key) => explore(key));
/** Adds the neighbors of a vertex to what is shown. While they load, its button says so. */
export const widen = reach<VKey>(async (key) => {
  const button = $('#expand');
  const timer = setTimeout(() => { button.setAttribute('aria-busy', 'true'); }, 300);
  try { return await expand(key); } finally { clearTimeout(timer); button.removeAttribute('aria-busy'); }
});

/** A double click: only it and its neighbors, however much was shown. Expand adds to what is shown. */
export const goInto = (key: Key) => focus(key);
