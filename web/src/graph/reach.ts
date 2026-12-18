// Going further into the graph from one element.
import { isVertex, state } from '../model/state.ts';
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

/** Shows more of the graph around a vertex: only it and its neighbors, or with a narrowed view its neighbors too. */
export const goInto = (key: Key) => (state.visible && isVertex(key) ? widen(key) : focus(key));
