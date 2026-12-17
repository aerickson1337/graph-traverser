// Starts everything, and keeps it up to date.
import { state, on, emit, isVertex, saved, save } from './model/state.js';
import { loadInfo, refresh } from './model/sync.js';
import { $ } from './lib/dom.js';
import { start as startCanvas } from './graph/canvas.js';
import { arrange } from './graph/arrange.js';
import { fit } from './graph/camera.js';
import { widen } from './graph/reach.js';
import { start as startPanel, escape } from './panel/panel.js';
import { remove } from './panel/remove.js';
import { start as startSidebar } from './views/sidebar.js';
import { start as startTable } from './views/table.js';
import { start as startSchema } from './views/schema.js';
import { startDock, toggleConsole } from './dock/dock.js';
import { exportGraph, importFile } from './top/files.js';
import { setPane, startPanes, views } from './top/panes.js';
import { startSearch } from './top/search.js';
import { status } from './top/status.js';

const EVERY = 3000; // milliseconds between looks at the graph

on((what) => {
  if (what === 'status') status();
  if (what === 'view') views();
  if (['selection', 'visible', 'data', 'status'].includes(what)) tools();
  if (what === 'form') setPane('right', true); // a form that cannot be seen is of no use
});

// Text on the canvas is drawn once, so the typeface has to be there before.
await Promise.allSettled(['13px "Space Grotesk"', 'bold 13px "Space Grotesk"', '12px "JetBrains Mono"'].map((f) => document.fonts.load(f)));

startCanvas();
startPanel();
startSidebar();
startTable();
startSchema();
startPanes();
startSearch();
startDock();

const refreshNow = () => refresh({ full: !state.partial });

$('#refresh').onclick = refreshNow;
$('#import').onclick = importFile;
$('#export').onclick = exportGraph;
$('#theme').onclick = () => {
  const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = next;
  localStorage.setItem('gt.theme', next);
  emit('theme');
};
$('#auto').checked = saved('auto', true);
$('#auto').onchange = (ev) => save('auto', ev.target.checked);

const one = () => (state.selection.length === 1 && isVertex(state.selection[0]) ? state.selection[0] : null);
const narrowed = () => state.visible || state.partial; // else all neighbors are there already
const expandIt = () => { if (one() && narrowed()) widen(one()); };
const connectIt = () => { if (one()) emit('connect', one()); };

$('#expand').onclick = expandIt;
$('#connect').onclick = connectIt;

function tools() {
  $('#expand').disabled = !one() || !narrowed();
  $('#connect').disabled = !one();
  $('#connect').hidden = state.info.readOnly;
}

const KEYS = {
  '/': () => $('#search').focus(),
  '`': toggleConsole,
  n: () => emit('new-vertex'),
  r: refreshNow,
  f: fit,
  a: () => { if (state.view === 'graph') arrange(); },
  c: connectIt,
  e: expandIt,
  Delete: () => remove(state.selection),
  Backspace: () => remove(state.selection),
};

addEventListener('keydown', (ev) => {
  if ($('#dialog').open) return;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(ev.target.tagName);
  if (ev.key === 'Escape' && ev.target.id !== 'search') {
    if (typing) ev.target.blur(); else escape();
    return;
  }
  if (typing || ev.ctrlKey || ev.metaKey || ev.altKey || !Object.hasOwn(KEYS, ev.key)) return;
  ev.preventDefault();
  KEYS[ev.key]();
});

status();
await loadInfo();
await refresh();
for (;;) {
  await new Promise((r) => { setTimeout(r, EVERY); });
  // Keep trying while disconnected, even with auto-refresh off.
  if (!document.hidden && (state.error || $('#auto').checked)) await refresh();
}
