import { state, on, emit, refresh, loadInfo, select, setView, saved, save, isVertex, element, nameOf, matches, matchingProp, caption, styleOf, findRemote, fetchMore } from './store.js';
import { connecting } from './connect.js';
import { upload } from './api.js';
import { $, h, toast, dialog, swatch, plural } from './ui.js';
import { show } from './value.js';
import * as canvas from './canvas.js';
import * as inspector from './inspector.js';
import * as sidebar from './sidebar.js';
import * as table from './table.js';
import * as schema from './schema.js';
import * as gremlin from './console.js';

/* ---- status ---- */

function status() {
  const ok = !state.error;
  $('#conn').className = `conn ${ok ? 'ok' : 'down'}`;
  $('#conn').replaceChildren(h('span', { class: 'dot' }), h('span', { class: 'url', title: state.info.url }, state.info.url.replace(/^wss?:\/\//, '').replace(/\/gremlin$/, '') || 'connecting'),
    state.info.readOnly ? h('span', { class: 'tag' }, 'read-only') : '');
  const b = $('#banner');
  b.hidden = ok;
  if (!ok) {
    b.textContent = state.error.status === 0 ? state.error.message
      : `Cannot read the graph at ${state.info.url || 'the Gremlin server'}. Trying again every few seconds. ${state.loaded ? 'What you see may be out of date. ' : ''}(${state.error.message.slice(0, 200)})`;
  }
  $('#import').hidden = state.info.readOnly;
}

/* ---- views ---- */

// Which side panes are open in each view. The schema view has no use for either.
const panes = { graph: { left: true, right: true }, table: { left: false, right: true }, ...saved('panes', {}) };
const PANES = { left: ['‹', '›', 'Labels and layout'], right: ['›', '‹', 'Properties'] }; // to close, to open, name

function views() {
  for (const v of ['graph', 'table', 'schema']) {
    $(`#view-${v}`).hidden = v !== state.view;
    const tab = $(`#tabs [data-view=${v}]`);
    tab.toggleAttribute('aria-current', v === state.view);
  }
  for (const [side, [close, open, what]] of Object.entries(PANES)) {
    const shown = panes[state.view]?.[side];
    const rail = $(`#${side}-rail`);
    $(`#${side}`).hidden = !shown;
    rail.hidden = shown === undefined;
    rail.replaceChildren(h('span', { class: 'arrow', 'aria-hidden': 'true' }, shown ? close : open), shown ? '' : h('span', { class: 'what' }, what));
    rail.setAttribute('aria-expanded', String(Boolean(shown)));
    rail.title = `${shown ? 'Hide' : 'Show'} ${what.toLowerCase()}`;
    rail.setAttribute('aria-label', rail.title);
  }
}

function setPane(side, shown) {
  if (!panes[state.view] || panes[state.view][side] === shown) return;
  panes[state.view][side] = shown;
  save('panes', panes);
  views();
}

/* ---- search ---- */

const ROOM = 8; // rows that vertices and edges each get when both have plenty
let hits = [];
let total = 0;
let asking = false; // whether the server is still looking through the rest of the graph
let active = 0;
let turn = 0;

// What was found may not be loaded, so nameOf() would not know it.
const titleOf = (el) => el.title ?? (isVertex(el.key) ? caption(el) : nameOf(el.key));

/** Lower is better. A label or property name is often shared by hundreds, so those go last. */
function score(el, q) {
  const id = show(el.id).toLowerCase();
  const name = isVertex(el.key) ? caption(el).toLowerCase() : '';
  if (id === q || name.startsWith(q)) return 0;
  if (name.includes(q)) return 1;
  const p = matchingProp(el, q);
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
  const q = $('#search').value.trim().toLowerCase();
  const mine = ++turn;
  if (!q) { hits = []; drawHits(false); return; }
  const all = [...state.vertices.values(), ...(connecting.from ? [] : state.edges.values())]; // an edge cannot be the end of one
  const local = all.filter((el) => matches(el, q));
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
  const q = $('#search').value.trim().toLowerCase();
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
  list.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
}

async function choose(el) {
  $('#search').value = '';
  $('#search').blur();
  const vertex = isVertex(el.key);
  try { if (!element(el.key)) await fetchMore(vertex ? [el.id] : [el.out, el.in]); } catch (e) { toast(e.message, 'error'); return; }
  if (!element(el.key)) { toast('It was deleted from the graph in the meantime.', 'error'); return; }
  if (vertex && inspector.takeTarget(el.key)) return;
  const ends = vertex ? [el.key] : [el.from, el.to];
  for (const k of ends) state.hidden.delete(`v:${element(k).label}`);
  if (!vertex) state.hidden.delete(`e:${el.label}`);
  emit('labels');
  if (state.view === 'schema') setView('graph');
  select([el.key], { reveal: true });
  emit('visible');
}

/* ---- import ---- */

async function importDialog() {
  const choice = await dialog((close) => {
    const file = h('input', { type: 'file', accept: '.json,.graphson,.ndjson', required: true });
    const replace = h('input', { type: 'checkbox' });
    const fresh = h('input', { type: 'checkbox' });
    return h('form', { onsubmit: (ev) => { ev.preventDefault(); close({ file: file.files[0], replace: replace.checked, fresh: fresh.checked }); } },
      h('h2', {}, 'Import a graph'),
      h('p', {}, 'Takes a GraphSON 3 file, from Export here or from TinkerPop’s own g.io().'),
      file,
      h('label', { class: 'check' }, replace, h('span', {}, 'Delete the current graph first', h('small', {}, `Removes everything that is in it now. Export it first if you may want it back.`))),
      h('label', { class: 'check' }, fresh, h('span', {}, 'Give everything new ids', h('small', {}, 'Needed if this graph does not accept the kind of ids in the file.'))),
      h('div', { class: 'buttons' }, h('button', { type: 'button', onclick: () => close(null) }, 'Cancel'), h('button', { class: 'primary' }, 'Import')));
  });
  if (!choice) return;
  const note = h('div', { class: 'toast' }, `Importing ${choice.file.name}…`);
  $('#toasts').append(note);
  try {
    const n = await upload(`import?replace=${choice.replace}&ids=${choice.fresh ? 'new' : 'keep'}`, choice.file);
    if (choice.replace) state.drafts.clear();
    toast(`Imported ${plural(n.vertices, 'vertex', 'vertices')} and ${plural(n.edges, 'edge')}`);
    state.visible = null;
    await refresh({ quiet: true, full: true });
    canvas.arrange();
  } catch (e) {
    toast(e.message, 'error');
    refresh({ quiet: true, full: true });
  } finally { note.remove(); }
}

async function exportFile() {
  // Fetched first, so an error shows up here and not as a broken download.
  try {
    const res = await fetch('api/export');
    if (!res.ok) throw new Error((await res.json()).error);
    const name = /filename="([^"]+)"/.exec(res.headers.get('Content-Disposition'))?.[1] ?? 'graph.json';
    const url = URL.createObjectURL(await res.blob());
    h('a', { href: url, download: name }).click();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  } catch (e) { toast(e.message, 'error'); }
}

/* ---- wiring ---- */

on((what) => {
  if (what === 'status') status();
  if (what === 'view') views();
  if (what === 'form') setPane('right', true); // a form that cannot be seen is of no use
});

canvas.start();
inspector.start();
sidebar.start();
table.start();
schema.start();

$('#tabs').addEventListener('click', (ev) => { const v = ev.target.dataset.view; if (v) setView(v); });
for (const side of Object.keys(PANES)) $(`#${side}-rail`).onclick = () => setPane(side, !panes[state.view][side]);
$('#refresh').onclick = () => refresh({ full: !state.partial });
$('#console-toggle').onclick = () => gremlin.toggle();
$('#import').onclick = importDialog;
$('#export').onclick = exportFile;
$('#theme').onclick = () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('gt.theme', next);
  emit('theme');
};
$('#auto').checked = saved('auto', true);
$('#auto').onchange = (ev) => save('auto', ev.target.checked);

$('#search').addEventListener('input', search);
$('#search').addEventListener('focus', search);
$('#search').addEventListener('blur', () => drawHits(false));
$('#search').addEventListener('keydown', (ev) => {
  if (ev.key === 'ArrowDown' || ev.key === 'ArrowUp') {
    ev.preventDefault();
    active = Math.max(0, Math.min(hits.length - 1, active + (ev.key === 'ArrowDown' ? 1 : -1)));
    drawHits(true);
  } else if (ev.key === 'Enter' && hits[active]) choose(hits[active]);
  else if (ev.key === 'Escape') { $('#search').value = ''; $('#search').blur(); }
});

addEventListener('keydown', (ev) => {
  if ($('#dialog').open) return;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName);
  if (ev.key === 'Escape' && ev.target.id !== 'search') {
    if (typing) ev.target.blur(); else inspector.escape();
    return;
  }
  if (typing || ev.ctrlKey || ev.metaKey || ev.altKey) return;
  const act = {
    '/': () => $('#search').focus(), '`': () => gremlin.toggle(), n: () => inspector.newVertex(), r: () => refresh({ full: !state.partial }),
    f: canvas.fit, c: () => inspector.connect(state.selection.length === 1 ? state.selection[0] : null),
    Delete: () => inspector.remove(state.selection), Backspace: () => inspector.remove(state.selection),
  }[ev.key];
  if (act) { ev.preventDefault(); act(); }
});

views();
status();
await loadInfo();
await refresh();
(async function poll() {
  for (;;) {
    await new Promise((r) => { setTimeout(r, 3000); });
    // Keep trying while disconnected, even with auto-refresh off.
    if (!document.hidden && (state.error || $('#auto').checked)) await refresh();
  }
}());
