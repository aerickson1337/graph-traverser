import { state, on, emit, refresh, loadInfo, select, setView, saved, save, matches, matchingProp, caption, styleOf, findRemote, fetchMore } from './store.js';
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

function views() {
  for (const v of ['graph', 'table', 'schema']) {
    $(`#view-${v}`).hidden = v !== state.view;
    const tab = $(`#tabs [data-view=${v}]`);
    tab.toggleAttribute('aria-current', v === state.view);
  }
}

/* ---- search ---- */

let hits = [];
let active = 0;
let turn = 0;

async function search() {
  const q = $('#search').value.trim().toLowerCase();
  const mine = ++turn;
  if (!q) { hits = []; drawHits(false); return; }
  const score = (v) => (caption(v).toLowerCase().startsWith(q) ? 0 : show(v.id).toLowerCase() === q ? 0 : caption(v).toLowerCase().includes(q) ? 1 : matches(v, q) ? 2 : 3);
  hits = [...state.vertices.values()].filter((v) => matches(v, q) || matchingProp(v, q)).sort((a, b) => score(a) - score(b)).slice(0, 12);
  active = 0;
  drawHits(true);
  if (!state.partial) return;
  await new Promise((r) => { setTimeout(r, 250); });
  if (mine !== turn) return;
  try {
    const more = await findRemote(q);
    if (mine !== turn) return;
    const known = new Set(hits.map((v) => v.key));
    hits = [...hits, ...more.filter((v) => !known.has(v.key))].slice(0, 20);
    drawHits(true);
  } catch (e) { toast(e.message, 'error'); }
}

function drawHits(open) {
  const list = $('#hits');
  const q = $('#search').value.trim().toLowerCase();
  list.hidden = !open;
  $('#search').setAttribute('aria-expanded', String(open));
  if (!open) return;
  list.replaceChildren(...(hits.length ? hits.map((v, i) => {
    const found = matchingProp(v, q);
    const why = found && show(found.value) !== caption(v) ? found : null;
    return h('li', { role: 'option', 'aria-selected': String(i === active), onmousedown: (ev) => { ev.preventDefault(); choose(v); } },
      swatch(styleOf(v.label)), h('span', { class: 'name' }, caption(v)), h('span', { class: 'quiet' }, v.label), why ? h('span', { class: 'why' }, `${why.key}: ${show(why.value)}`) : '');
  }) : [h('li', { class: 'quiet' }, 'Nothing matches.')]));
  list.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' });
}

async function choose(v) {
  $('#search').value = '';
  $('#search').blur();
  try { if (!state.vertices.has(v.key)) await fetchMore([v.id]); } catch (e) { toast(e.message, 'error'); return; }
  if (inspector.takeTarget(v.key)) return;
  state.hidden.delete(`v:${v.label}`);
  emit('labels');
  if (state.view === 'schema') setView('graph');
  select([v.key], { reveal: true });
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
});

canvas.start();
inspector.start();
sidebar.start();
table.start();
schema.start();

$('#tabs').addEventListener('click', (ev) => { const v = ev.target.dataset.view; if (v) setView(v); });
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
