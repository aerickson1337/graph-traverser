// Links into the graph: what to show comes after the # of the page's address, as steps in their order.
//   #id=1037                         a vertex with its neighbors
//   #edge=16425                      an edge with its ends
//   #find=label:order freight:>90    what a search finds
//   #view=Late orders&range=7d       a view that the server offers
//   #id=1037&expand=1042,1051&hide=7 what someone else has on the canvas, by how it came there
import { emit, isEdge, on, setView, state } from '../model/state.ts';
import { added, before, bring, expand, explore, hide, interrupt, select, shown, showOnly, startOver, type Start } from '../model/scope.ts';
import { current, idsOf, type How, type Told } from '../model/steps.ts';
import { retell, selectsJust } from '../model/retell.ts';
import { openNamed } from '../model/open.ts';
import { loadFound, showFound } from '../model/find.ts';
import { address } from './address.ts';
import { sayCut } from '../graph/reach.ts';
import { post } from '../lib/api.ts';
import { copy, during, oops, plural, Superseded, toast } from '../lib/dom.ts';
import { isEditable, same, show } from '../lib/value.ts';
import type { Element, VKey, Value } from '../model/types.ts';

const LONGEST = 4000; // characters. Chats and mail programs cut longer links, or refuse them

const asked = () => new URLSearchParams(location.hash.slice(1));

/* writing */

// Ids and labels stand in lists with commas between them, so a comma of their own is written as %2C first.
const listed = (texts: string[]) => texts.map((t) => t.replace(/[%,]/g, encodeURIComponent)).join(',');

/** For the address. A comma and a colon are fine there, and brackets at the end are what programs lose. */
const encoded = (s: string) => encodeURIComponent(s).replace(/%2C/g, ',').replace(/%3A/g, ':').replace(/[()'!*]/g, (c) => `%${c.charCodeAt(0).toString(16)}`);

export const linkTo = (el: Element) => address(`${isEdge(el) ? 'edge' : 'id'}=${encodeURIComponent(show(el.id))}`);

type Part = [name: string, text: string];

const MIXED = 'mixed'; // the graph has ids of several types, so each says its own: int:5

const written = (id: Value, type: string) => (type === MIXED ? `${id.t}:${show(id)}` : show(id));

/** The id of an edge, with its type only if another edge has the same text as its id. */
const ofEdge = (id: Value) => { const e = edgeWith(show(id)); return e && !same(e.id, id) ? `${id.t}:${show(id)}` : show(id); };

const partOf = ({ how, what }: Told, type: string): Part => [how, typeof what === 'string' ? what : how === 'edge' ? what.map(ofEdge).join('') : how === 'id' ? what.map((id) => written(id, type)).join('') : listed(what.map((id) => written(id, type)))];

/** What is selected on the canvas, unless what the link does selects just that. */
function picked(told: Told[]): { vertices: Element[]; edges: Element[] } | null {
  const [first] = current();
  if (first && told[0]?.how === 'find' && !told.some(({ how }) => how === 'hide') && selectsJust(first)) return null; // Hide ends a selection
  const last = told.findLast(({ how }) => ['id', 'edge', 'find', 'hide'].includes(how)); // the others leave it as it is
  const { vertices, edges } = shown();
  const chosen = new Set(state.selection);
  const its = { vertices: vertices.filter((v) => chosen.has(v.key)), edges: edges.filter((e) => chosen.has(e.key)) };
  const by = (how: How, els: Element[]) => same(els.map((el) => el.id), last?.how === how ? last.what : []);
  return last?.how !== 'find' && by('id', its.vertices) && by('edge', its.edges) ? null : its;
}

/** The type of these ids. With it, the page can ask for them, and does not have to search for them. */
function typeOf(ids: Value[]) {
  if (!ids.every(isPlain)) return ''; // such as a map, which has no text that says what it is
  const types = new Set(ids.map((id) => id.t));
  return types.size > 1 ? MIXED : ids[0]?.t ?? '';
}

const isPlain = (id: Value) => isEditable(id.t) && typeof id.v === 'string';

/** What is on the canvas, for after the # of an address. */
function canvas(withSelection = true) {
  const { open, hidden, prefs } = state;
  const told = retell();
  const selected = withSelection ? picked(told) : null;
  const type = typeOf([...told.flatMap(({ how, what }) => (typeof what === 'string' || how === 'edge' ? [] : what)), ...(selected?.vertices ?? []).map((v) => v.id)]);
  const parts: Part[] = [['view', open.view], ['range', open.range ?? ''], ['ids', type]];
  const rest: Part[] = [['without', listed([...hidden])], ['unconnected', prefs.hideUnconnected ? 'hidden' : '']];
  const selection: Part[] = selected ? [['select', listed(selected.vertices.map((v) => written(v.id, type)))]] : [];
  if (selected?.edges.length) selection.push(['select-edge', listed(selected.edges.map((e) => ofEdge(e.id)))]);
  return [...parts.filter(([, text]) => text), ...told.map((a) => partOf(a, type)), ...rest.filter(([, text]) => text), ...selection]
    .map(([name, text]) => `${name}=${encoded(text)}`).join('&');
}

/** The address of what is on the canvas, in the whole viewer. */
export const linkToCanvas = () => address(canvas());

/** Copies a link to what is on the canvas. */
export function share() {
  if (state.open.mine) { toast(`The view ${state.open.view} is saved in this browser only, so a link to it works nowhere else. The Views tab can copy it for the server’s file.`, 'error'); return; }
  const all = address(canvas());
  const link = all.length > LONGEST ? address(canvas(false)) : all;
  if (link.length > LONGEST) {
    toast(`A link to this canvas would have ${link.length.toLocaleString('en')} characters, and many programs cut such links. Links stay short after Focus, Expand or a search, however much those show.`, 'error');
  } else void copy(link, `Copied a link to the whole canvas${link === all ? '' : ', without what is selected'}`);
}

/* reading */

/** Has the page start with the view of its link, so that it does not load another one first. */
export function startWithLinked() {
  const view = asked().get('view');
  if (view) state.open = { view, range: asked().get('range') };
}

let came: unknown[] | null = null; // what we had done to the canvas once the link was opened, while the address has it

/** What we did to the canvas. What others do to the graph is not in it: the link stays right. */
const ours = () => [state.open, state.prefs.hideUnconnected, [...state.hidden].sort().join(), ...state.steps.filter(({ aside }) => aside !== 'theirs')];

/** A link that is being opened. */
interface Reading {
  type: string; // of the ids of vertices
  lost: number; // vertices that are gone
}

/** Thrown when there is nothing left of what a link is to. */
class Gone extends Error {}

let latest = 0; // which link counts

/** Shows what the address asks for. The address keeps it until the canvas shows something else. */
export async function follow() {
  const link = asked();
  if (!['view', ...Object.keys(STEPS)].some((name) => link.has(name))) return;
  const my = ++latest;
  const its: Reading = { type: link.get('ids') ?? '', lost: 0 };
  came = null;
  interrupt();
  try {
    if (!state.loaded) await new Promise<void>((done) => { on('data', () => { done(); }); }); // the database is not there yet
    const view = link.get('view');
    if (my === latest && view) await openLinked(view, link.get('range'));
    if (my !== latest) return;
    clean();
    for (const [name, text] of link) {
      if (Object.hasOwn(STEPS, name) && (text || name === 'select' || name === 'show')) await STEPS[name]?.(text, its);
      if (my !== latest) return;
    }
    if (its.lost) toast(`${plural(its.lost, 'vertex', 'vertices')} of the link ${its.lost === 1 ? 'is' : 'are'} not in the graph any more.`, 'error');
  } catch (e) {
    if (my !== latest) return;
    oops(e);
    if (e instanceof Gone || e instanceof Superseded) { forget(); return; } // else it may work when one loads the page again
  }
  came = ours();
}

function forget() { came = null; if (location.hash) history.replaceState(null, '', location.pathname + location.search); }

on(['visible', 'labels', 'open'], () => {
  if (!came) return;
  const now = ours();
  if (now.length !== came.length || now.some((x, i) => x !== came?.[i])) forget();
});

async function openLinked(view: string, range: string | null) {
  const { open } = state;
  if (!open.mine && open.view === view && (!range || range === open.range)) return; // the page started with it
  const opening = openNamed(view, false, range);
  if (opening) await opening; else toast(`The link is to a view called ${view}, which there is not.`, 'error');
}

/** Takes away what was done to the canvas before, so that a link shows everyone the same. */
function clean() {
  setView('graph');
  state.hidden.clear();
  select([]);
  state.prefs.hideUnconnected = false; // not saved: it is the link's, and not the reader's
  emit('labels');
  if (state.visible || state.extra.size) startOver(); else emit('visible');
}

const STEPS: Partial<Record<string, (text: string, its: Reading) => unknown>> = {
  id: async (text, its) => {
    const start = before();
    const [key] = await present([text], its, start);
    if (!key) throw gone(text);
    sayCut(await explore(key, start));
  },
  edge: async (text) => {
    const start = before();
    if (!edgeWith(text)) await during('Opening the link…', ends(text, start));
    const e = edgeWith(text);
    if (!e) throw gone(text);
    await explore(e.key, start);
  },
  find: async (text) => { if (!await during('Loading what matches…', showFound(text))) throw new Gone(`The link is to a search, and nothing matches ${text}.`); },
  with: (text) => during('Loading what matches…', loadFound(text)),
  show: async (text, its) => {
    const start = before();
    showOnly(await present(entries(text), its, start), start);
  },
  add: async (text, its) => {
    const start = before();
    const keys = await present(entries(text), its, start);
    added(start, { how: 'add', what: idsOf(keys), keys });
  },
  expand: async (text, its) => {
    for (const id of entries(text)) { // one by one, since one may come with the one before it
      const start = before();
      for (const key of await present([id], its, start)) sayCut(await expand(key, start));
    }
  },
  hide: (text, { type }) => { hide(entries(text).flatMap((id) => vertex(id, type)?.key ?? [])); }, // what is gone is hidden too
  without: (text) => { for (const label of entries(text)) state.hidden.add(label); emit('labels'); emit('visible'); }, // after a search, which turns on what it finds
  unconnected: (text) => { state.prefs.hideUnconnected = text === 'hidden'; emit('labels'); emit('visible'); },
  select: (text, { type }) => { select(entries(text).flatMap((id) => vertex(id, type)?.key ?? [])); },
  'select-edge': (text) => { select([...state.selection, ...entries(text).flatMap((id) => edgeWith(id)?.key ?? [])]); },
};

const gone = (id: string) => new Gone(`The link is to ${id}, and nothing in the graph has that id.`);

/** The texts of a list, each once. A % that means nothing was typed by hand. */
const entries = (text: string) => [...new Set(text.split(',').filter(Boolean).map((t) => { try { return decodeURIComponent(t); } catch { return t; } }))];

const edgeWith = (id: string) => {
  const all = [...state.edges.values()];
  return all.find((e) => show(e.id) === id) ?? all.find((e) => `${e.id.t}:${show(e.id)}` === id);
};

const vertex = (id: string, type: string) => [...state.vertices.values()].find((v) => written(v.id, type) === id && (!type || type === MIXED || v.id.t === type));

/** The vertices with these ids, loading those that are not here. */
async function present(ids: string[], its: Reading, start: Start): Promise<VKey[]> {
  const { type } = its;
  const missing = ids.filter((id) => !vertex(id, type));
  if (missing.length) await during('Opening the link…', fetched(missing, type, start));
  const keys = ids.flatMap((id) => vertex(id, type)?.key ?? []);
  its.lost += ids.length - keys.length;
  return keys;
}

/** Whatever has this id, of any type. The server looks at everything for it. */
const withId = (id: string) => post('search', { text: '', terms: [{ key: 'id', op: ':=', value: id }] });

/** Loads the ends of the edge with this id. */
async function ends(id: string, start: Start) {
  const { edges } = await withId(id);
  if (edges.length) await bring(start, edges.flatMap((e) => [e.out, e.in]));
}

/** Loads the vertices with these ids, after a search for them if the link does not say of what type they are. */
async function fetched(ids: string[], type: string, start: Start) {
  const wanted: Value[] = [];
  for (const id of ids) {
    const [, its = type, itself = id] = type === MIXED ? /^(\w+):([\s\S]*)$/.exec(id) ?? [] : [];
    if (isEditable(its)) wanted.push({ t: its, v: itself } as Value);
    else wanted.push(...(await withId(id)).vertices.map((v) => v.id));
  }
  if (wanted.length) await bring(start, wanted);
}
