// Going further into the graph from one element.
import { state } from '../model/state.ts';
import { expand, explore } from '../model/scope.ts';
import { oops, toast } from '../lib/dom.ts';
import type { Key, VKey } from '../model/types.ts';

const reach = <K extends Key>(how: (key: K) => Promise<boolean>) => async (key: K) => {
  try {
    if (await how(key)) toast(`This vertex has a lot of neighbors. Only ${state.info.neighbors} of them were added.`);
  } catch (e) { oops(e); }
};

/** Shows only a vertex with its neighbors, or an edge with its ends. */
export const focus = reach<Key>(explore);
/** Adds the neighbors of a vertex to what is shown. */
export const widen = reach<VKey>(expand);

/** A double click: only it and its neighbors, however much was shown. Expand adds to what is shown. */
export const goInto = (key: Key) => focus(key);
