// The search box.
import { element, emit, isVertex, setView, state } from '../model/state.ts';
import { findRemote, type Hit } from '../model/remote.ts';
import { added, before, bring, endsOf, select } from '../model/scope.ts';
import { caption, nameOf, styleOf } from '../model/look.ts';
import { findLoaded, keep, loadFound, searches, showFound } from '../model/find.ts';
import { filterBy } from '../views/table.ts';
import { isEmpty, matchingProp, parse } from '../model/query.ts';
import { $, during, h, oops, swatch, toast } from '../lib/dom.ts';
import { show } from '../lib/value.ts';
import { connecting } from '../graph/connect.ts';
import { takeTarget } from '../panel/create.ts';
import type { Query } from '../api.gen.ts';

const box = () => $<HTMLInputElement>('#search');

const ROOM = 8; // rows that vertices and edges each get when both have plenty

let hits: Hit[] = [];

let total = 0;

let asking = false; // whether the server is still looking through the rest of the graph

let active = 0;

let turn = 0;

// What was found may not be loaded, so nameOf() would not know it.
const titleOf = (el: Hit) => ('title' in el && el.title) || (isVertex(el.key) ? caption(el) : nameOf(el.key));

/** Lower is better. A label or property name is often shared by hundreds, so those go last. */
function score(el: Hit, query: Query) {
  const q = query.text.toLowerCase();
  if (!q) return 0;
  const id = show(el.id).toLowerCase();
  const name = isVertex(el.key) ? caption(el).toLowerCase() : '';
  if (id === q || name.startsWith(q)) return 0;
  if (name.includes(q)) return 1;
  const p = matchingProp(el, query);
  return (p && show(p.value).toLowerCase().includes(q)) || id.includes(q) ? 2 : 3;
}

function pickHits(found: Hit[], q: Query) {
  const ranked = (list: Hit[]) => list.map((el) => [score(el, q), el] as const).sort((a, b) => a[0] - b[0]).map(([, el]) => el);
  const vertices = ranked(found.filter((el) => isVertex(el.key)));
  const edges = ranked(found.filter((el) => !isVertex(el.key)));
  total = found.length;
  hits = [...vertices.slice(0, Math.max(ROOM, 2 * ROOM - edges.length)), ...edges.slice(0, Math.max(ROOM, 2 * ROOM - vertices.length))];
}

async function search() {
  const q = parse(box().value);
  const mine = ++turn;
  if (isEmpty(q)) { hits = []; drawHits(false); return; }
  const possible = (el: Hit) => isVertex(el.key) || !connecting.from; // an edge cannot be the end of one
  const local = findLoaded(q).filter(possible);
  active = 0;
  asking = state.partial || state.edgesCut;
  pickHits(local, q);
  drawHits(true);
  if (!asking) return;
  await new Promise((r) => { setTimeout(r, 250); });
  if (mine !== turn) return;
  try {
    const typed = box().value;
    const more = await findRemote(typed);
    if (mine !== turn) return;
    asking = false;
    const now = parse(typed); // it may have met a name that was not known
    const loaded = findLoaded(now).filter(possible);
    const known = new Set(loaded.map((el) => el.key));
    const chosen = hits[active]?.key;
    pickHits([...loaded, ...more.filter((el) => !known.has(el.key) && possible(el))], now);
    active = Math.max(0, hits.findIndex((el) => el.key === chosen));
    drawHits(true);
  } catch (e) {
    if (mine === turn) { asking = false; drawHits(!$('#hits').hidden); }
    oops(e);
  }
}

function drawHits(open: boolean) {
  const list = $('#hits');
  const q = parse(box().value);
  list.hidden = !open;
  box().setAttribute('aria-expanded', String(open));
  if (!open) return;
  list.replaceChildren(...hits.map((el, i) => {
    const vertex = isVertex(el.key);
    const found = matchingProp(el, q);
    const why = found && show(found.value) !== (vertex && caption(el)) ? found : null;
    return h('li', { role: 'option', 'aria-selected': String(i === active), onmousedown: (ev) => { ev.preventDefault(); void choose(el); } },
      vertex ? swatch(styleOf(el.label)) : h('span', { class: 'wire' }), h('span', { class: 'name' }, titleOf(el)),
      vertex ? h('span', { class: 'quiet' }, el.label) : '', why ? h('span', { class: 'why' }, `${why.key}: ${show(why.value)}`) : '');
  }));
  if (asking) list.append(h('li', { class: 'quiet' }, h('span', { class: 'spinner small' }), 'Searching the whole graph…'));
  else if (!hits.length) list.append(h('li', { class: 'quiet' }, 'Nothing matches.'));
  // A search of the whole graph stops early, so then the total is not known.
  else if (total > hits.length) list.append(h('li', { class: 'quiet' }, state.partial || state.edgesCut ? 'There are more. Type more to narrow it down.' : `${(total - hits.length).toLocaleString('en')} more. Type more to narrow it down.`));
  if (hits.length && !connecting.from) list.append(footer());
  list.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
}

/** What can be done with everything that was found. */
function footer() {
  const text = box().value.trim();
  const act = (run: () => void) => (ev: Event) => { ev.preventDefault(); box().value = ''; box().blur(); run(); };
  const inTable = state.view === 'table';
  const load = async () => { if (inTable) { await loadFound(text); filterBy(text); } else await showFound(text); };
  const all = () => { during('Loading what matches…', load()).catch(oops); };
  return h('li', { class: 'for-all' }, h('button', { tabIndex: -1, onmousedown: act(all) }, inTable ? 'List all in the table' : 'Show all in the graph', h('kbd', {}, 'Shift ⏎')),
    !searches.includes(text) && h('button', { tabIndex: -1, onmousedown: act(() => { keep(text); toast('Saved in the pane on the left'); }) }, 'Save this search'));
}

/** Selects a hit, bringing it to the canvas if it is not there. */
export async function choose(el: Hit) {
  box().value = '';
  box().blur();
  const start = before();
  const ids = 'out' in el ? [el.out, el.in] : [el.id];
  try {
    if (!element(el.key)) { await during('Loading what you chose…', bring(start, ids)); }
  } catch (e) { oops(e); return; }
  if (!element(el.key)) { toast('It was deleted from the graph in the meantime.', 'error'); return; }
  if (isVertex(el.key) && takeTarget(el.key)) return;
  for (const k of endsOf(el.key)) state.hidden.delete(`v:${element(k)?.label}`);
  if (!isVertex(el.key)) state.hidden.delete(`e:${el.label}`);
  emit('labels');
  if (state.view !== 'graph' && state.view !== 'table') setView('graph');
  added(start, { how: 'add', what: ids, keys: endsOf(el.key) });
  select([el.key], { reveal: true });
  emit('visible');
}

export function startSearch() {
  const input = box();
  input.addEventListener('input', () => void search());
  input.addEventListener('focus', () => void search());
  input.addEventListener('blur', () => { turn++; drawHits(false); }); // what is still being looked up must not open the list again
  input.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      active = Math.max(0, Math.min(hits.length - 1, active + (ev.key === 'ArrowDown' ? 1 : -1)));
      drawHits(true);
    } else if (ev.key === 'Enter' && ev.shiftKey && hits.length && !connecting.from) $('#hits .for-all button').dispatchEvent(new MouseEvent('mousedown', { cancelable: true }));
    else if (ev.key === 'Enter') { const hit = hits[active]; if (hit) void choose(hit); }
    else if (ev.key === 'Escape') { input.value = ''; input.blur(); }
  });
}
