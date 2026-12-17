// The search box.
import { element, emit, isVertex, setView, state } from '../model/state.js';
import { fetchMore, findRemote } from '../model/sync.js';
import { select } from '../model/scope.js';
import { caption, nameOf, styleOf } from '../model/look.js';
import { findLoaded, keep, searches, showFound } from '../model/find.js';
import { isEmpty, matchingProp, parse } from '../model/query.js';
import { $, h, swatch, toast } from '../lib/dom.js';
import { show } from '../lib/value.js';
import { connecting } from '../graph/connect.js';
import { takeTarget } from '../panel/create.js';

const ROOM = 8; // rows that vertices and edges each get when both have plenty

let hits = [];

let total = 0;

let asking = false; // whether the server is still looking through the rest of the graph

let active = 0;

let turn = 0;

// What was found may not be loaded, so nameOf() would not know it.
const titleOf = (el) => el.title ?? (isVertex(el.key) ? caption(el) : nameOf(el.key));

/** Lower is better. A label or property name is often shared by hundreds, so those go last. */
function score(el, query) {
  const q = query.text.toLowerCase();
  if (!q) return 0;
  const id = show(el.id).toLowerCase();
  const name = isVertex(el.key) ? caption(el).toLowerCase() : '';
  if (id === q || name.startsWith(q)) return 0;
  if (name.includes(q)) return 1;
  const p = matchingProp(el, query);
  return (p && show(p.value).toLowerCase().includes(q)) || id.includes(q) ? 2 : 3;
}

function pickHits(found, q) {
  const ranked = (list) => list.map((el) => [score(el, q), el]).sort((a, b) => a[0] - b[0]).map(([, el]) => el);
  const vertices = ranked(found.filter((el) => isVertex(el.key)));
  const edges = ranked(found.filter((el) => !isVertex(el.key)));
  total = found.length;
  hits = [...vertices.slice(0, Math.max(ROOM, 2 * ROOM - edges.length)), ...edges.slice(0, Math.max(ROOM, 2 * ROOM - vertices.length))];
}

async function search() {
  const q = parse($('#search').value);
  const mine = ++turn;
  if (isEmpty(q)) { hits = []; drawHits(false); return; }
  const local = findLoaded(q).filter((el) => isVertex(el.key) || !connecting.from); // an edge cannot be the end of one
  active = 0;
  asking = state.partial || state.edgesCut;
  pickHits(local, q);
  drawHits(true);
  if (!asking) return;
  await new Promise((r) => { setTimeout(r, 250); });
  if (mine !== turn) return;
  try {
    const more = await findRemote(q);
    if (mine !== turn) return;
    asking = false;
    const known = new Set(local.map((el) => el.key));
    const chosen = hits[active]?.key;
    pickHits([...local, ...more.filter((el) => !known.has(el.key) && (isVertex(el.key) || !connecting.from))], q);
    active = Math.max(0, hits.findIndex((el) => el.key === chosen));
    drawHits(true);
  } catch (e) {
    if (mine === turn) { asking = false; drawHits(!$('#hits').hidden); }
    toast(e.message, 'error');
  }
}

function drawHits(open) {
  const list = $('#hits');
  const q = parse($('#search').value);
  list.hidden = !open;
  $('#search').setAttribute('aria-expanded', String(open));
  if (!open) return;
  list.replaceChildren(...hits.map((el, i) => {
    const vertex = isVertex(el.key);
    const found = matchingProp(el, q);
    const why = found && show(found.value) !== (vertex && caption(el)) ? found : null;
    return h('li', { role: 'option', 'aria-selected': String(i === active), onmousedown: (ev) => { ev.preventDefault(); choose(el); } },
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
  const text = $('#search').value.trim();
  const act = (run) => (ev) => { ev.preventDefault(); $('#search').value = ''; $('#search').blur(); run(); };
  const all = () => showFound(text).catch((e) => toast(e.message, 'error'));
  return h('li', { class: 'for-all' }, h('button', { tabIndex: -1, onmousedown: act(all) }, 'Show all in the graph', h('kbd', {}, 'Shift ⏎')),
    !searches.includes(text) && h('button', { tabIndex: -1, onmousedown: act(() => { keep(text); toast('Saved in the pane on the left'); }) }, 'Save this search'));
}

async function choose(el) {
  $('#search').value = '';
  $('#search').blur();
  const vertex = isVertex(el.key);
  try { if (!element(el.key)) await fetchMore(vertex ? [el.id] : [el.out, el.in]); } catch (e) { toast(e.message, 'error'); return; }
  if (!element(el.key)) { toast('It was deleted from the graph in the meantime.', 'error'); return; }
  if (vertex && takeTarget(el.key)) return;
  const ends = vertex ? [el.key] : [el.from, el.to];
  for (const k of ends) state.hidden.delete(`v:${element(k).label}`);
  if (!vertex) state.hidden.delete(`e:${el.label}`);
  emit('labels');
  if (state.view === 'schema') setView('graph');
  select([el.key], { reveal: true });
  emit('visible');
}

export function startSearch() {
  const box = $('#search');
  box.addEventListener('input', search);
  box.addEventListener('focus', search);
  box.addEventListener('blur', () => { turn++; drawHits(false); }); // what is still being looked up must not open the list again
  box.addEventListener('keydown', (ev) => {
    if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
      ev.preventDefault();
      active = Math.max(0, Math.min(hits.length - 1, active + (ev.key === 'ArrowDown' ? 1 : -1)));
      drawHits(true);
    } else if (ev.key === 'Enter' && ev.shiftKey && hits.length && !connecting.from) $('#hits .for-all button').dispatchEvent(new MouseEvent('mousedown', { cancelable: true }));
    else if (ev.key === 'Enter' && hits[active]) choose(hits[active]);
    else if (ev.key === 'Escape') { box.value = ''; box.blur(); }
  });
}
