// Links to something in the graph: what to show comes after the # of the page's address.
//   #id=1037                      a vertex with its neighbors, or an edge with its ends
//   #find=label:order freight:>90 what a search finds
//   #view=Late orders&range=7d    a view that the server offers
import { emit, isVertex, state } from '../model/state.ts';
import { bring, before, endsOf } from '../model/scope.ts';
import { openNamed } from '../model/open.ts';
import { showFound } from '../model/find.ts';
import { focus } from '../graph/reach.ts';
import { post } from '../lib/api.ts';
import { during, oops, toast } from '../lib/dom.ts';
import { show } from '../lib/value.ts';
import type { Element } from '../model/types.ts';

const asked = () => new URLSearchParams(location.hash.slice(1));

export const linkTo = (el: Element) => `${location.origin}${location.pathname}${location.search}#id=${encodeURIComponent(show(el.id))}`;

/** Has the page start with the view of its link, so that it does not load another one first. */
export function startWithLinked() {
  const view = asked().get('view');
  if (view) state.open = { view, range: asked().get('range') };
}

/** Shows what the address asks for, and takes that out of the address: the next click makes it untrue. */
export async function follow() {
  const link = asked();
  const [view, id, find] = [link.get('view'), link.get('id'), link.get('find')];
  if (!view && !id && !find) return;
  history.replaceState(null, '', location.pathname + location.search);
  try {
    if (view) await openLinked(view, link.get('range'));
    if (id) await during('Opening the link…', showId(id));
    else if (find && !await during('Loading what matches…', showFound(find))) toast(`The link is to a search, and nothing matches ${find}.`, 'error');
  } catch (e) { oops(e); }
}

async function openLinked(view: string, range: string | null) {
  const { open } = state;
  if (!open.mine && open.view === view && (!range || range === open.range)) return; // the page started with it
  const opening = openNamed(view, false, range);
  if (opening) await opening; else toast(`The link is to a view called ${view}, which there is not.`, 'error');
}

async function showId(id: string) {
  const el = loaded(id) ?? await fetched(id);
  if (!el) { toast(`The link is to ${id}, and nothing in the graph has that id.`, 'error'); return; }
  for (const k of endsOf(el.key)) state.hidden.delete(`v:${state.vertices.get(k)?.label}`);
  if (!isVertex(el.key)) state.hidden.delete(`e:${el.label}`);
  emit('labels');
  await focus(el.key);
}

const loaded = (id: string): Element | undefined => [...state.vertices.values(), ...state.edges.values()].find((el) => show(el.id) === id);

/** Loads what has an id. The link does not say of what type that is: a search finds any, by looking at everything. */
async function fetched(id: string) {
  const { vertices, edges } = await post('search', { text: '', terms: [{ key: 'id', op: ':=', value: id }] });
  await bring(before(), [...vertices.map((v) => v.id), ...edges.flatMap((e) => [e.out, e.in])]);
  return loaded(id);
}
