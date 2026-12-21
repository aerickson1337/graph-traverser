// Starts everything, and keeps it up to date.
import { state, on, emit, isVertex, saved, save } from './model/state.ts';
import { askFirst, loadInfo, refresh } from './model/sync.ts';
import { $ } from './lib/dom.ts';
import { start as startCanvas } from './graph/canvas.ts';
import { arrange } from './graph/arrange.ts';
import { fit } from './graph/camera.ts';
import { widen } from './graph/reach.ts';
import { canGoBack, goBack, showOnly } from './model/scope.ts';
import { start as startPanel, escape } from './panel/panel.ts';
import { remove } from './panel/remove.ts';
import { start as startSidebar } from './views/sidebar.ts';
import { start as startTable } from './views/table.ts';
import { start as startSchema } from './views/schema.ts';
import { startDock, toggleConsole } from './dock/dock.ts';
import { exportGraph, importFile } from './top/files.ts';
import { setPane, startPanes, views } from './top/panes.ts';
import { startSearch } from './top/search.ts';
import { status } from './top/status.ts';

const EVERY = 3000; // milliseconds between looks at a part of the graph, or after a failed one
const WAIT = 25; // seconds the server may hold a look at the whole graph, until it changes
const GAP = 1000; // the fewest milliseconds between looks, even while it keeps changing

const asked = askFirst();

on('status', status);
on('view', views);
on(['selection', 'visible', 'data', 'status'], tools);
on('form', () => setPane('right', true)); // a form that cannot be seen is of no use

// Text on the canvas is drawn once, so the typeface has to be there before.
await Promise.allSettled(['13px "Space Grotesk Variable"', 'bold 13px "Space Grotesk Variable"', '12px "JetBrains Mono Variable"'].map((f) => document.fonts.load(f)));

startCanvas();
startPanel();
startSidebar();
startTable();
startSchema();
startPanes();
startSearch();
startDock();

const refreshNow = () => refresh({ full: !state.partial });
const auto = $<HTMLInputElement>('#auto');

$('#refresh').onclick = refreshNow;
$('#import').onclick = importFile;
$('#export').onclick = exportGraph;
$('#theme').onclick = () => {
  const next = document.documentElement.dataset['theme'] === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset['theme'] = next;
  localStorage.setItem('gt.theme', next);
  emit('theme');
};
auto.checked = saved<boolean>('auto', true);
auto.onchange = () => save('auto', auto.checked);

const one = () => { const [key] = state.selection; return state.selection.length === 1 && key && isVertex(key) ? key : null; };
const narrowed = () => state.visible || state.partial; // else all neighbors are there already
const expandIt = () => { const v = one(); if (v && narrowed()) void widen(v); };
const connectIt = () => { const v = one(); if (v) emit('connect', v); };
const backIt = () => { if (state.view === 'graph') goBack(); };
const showAll = () => { if (state.view === 'graph' && state.visible) showOnly(null); };

$('#expand').onclick = expandIt;
$('#connect').onclick = connectIt;
$('#back').onclick = backIt;
$('#show-all').onclick = showAll;

function tools() {
  $<HTMLButtonElement>('#expand').disabled = !one() || !narrowed();
  $<HTMLButtonElement>('#connect').disabled = !one();
  $('#connect').hidden = state.info.readOnly;
  $<HTMLButtonElement>('#back').disabled = !canGoBack();
  $<HTMLButtonElement>('#show-all').disabled = !state.visible;
}

const KEYS: Record<string, () => unknown> = {
  '/': () => $('#search').focus(),
  '`': toggleConsole,
  n: () => emit('new-vertex'),
  r: refreshNow,
  f: fit,
  a: () => { if (state.view === 'graph') void arrange(); },
  c: connectIt,
  e: expandIt,
  b: backIt,
  s: showAll,
  Delete: () => remove(state.selection),
  Backspace: () => remove(state.selection),
};

addEventListener('keydown', (ev) => {
  if ($<HTMLDialogElement>('#dialog').open) return;
  const target = ev.target as HTMLElement;
  const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
  if (ev.key === 'Escape' && target.id !== 'search') {
    if (typing) target.blur(); else escape();
    return;
  }
  const run = KEYS[ev.key];
  if (typing || ev.ctrlKey || ev.metaKey || ev.altKey || !run || !Object.hasOwn(KEYS, ev.key)) return;
  ev.preventDefault();
  void run();
});

status();
await loadInfo(asked.info); // first, since it says what to write under the vertices
await refresh({ asked: asked.graph });
const pause = (ms: number) => new Promise((r) => { setTimeout(r, ms); });
// Keep trying while disconnected, even with auto-refresh off.
const watching = () => !document.hidden && (state.error !== null || auto.checked);
for (;;) {
  if (!watching()) { await pause(EVERY); continue; }
  const hold = !state.partial && !state.error; // the server watches only the whole graph
  const started = Date.now();
  const ok = await refresh(hold ? { wait: WAIT, still: watching } : {});
  await pause(ok && hold ? GAP - (Date.now() - started) : EVERY);
}
