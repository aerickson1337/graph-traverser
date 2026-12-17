// Going further into the graph from one element.
import { state } from '../model/state.js';
import { expand, explore } from '../model/scope.js';
import { toast } from '../lib/dom.js';

const reach = (how) => async (key) => {
  try {
    if (await how(key)) toast(`This vertex has a lot of neighbors. Only ${state.info.neighbors} of them were added.`);
  } catch (e) { toast(e.message, 'error'); }
};

/** Shows only a vertex with its neighbors, or an edge with its ends. */
export const focus = reach(explore);
/** Adds the neighbors of a vertex to what is shown. */
export const widen = reach(expand);
