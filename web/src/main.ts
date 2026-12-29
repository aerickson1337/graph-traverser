// Starts everything, and keeps it up to date.
import { state, on, emit, isVertex, saved, save, setPref } from './model/state.ts';
import { askFirst, loadInfo, refresh, watched } from './model/sync.ts';
import { ApiError } from './lib/api.ts';
import { $, oops } from './lib/dom.ts';
import { start as startCanvas } from './graph/canvas.ts';
import { arrange } from './graph/arrange.ts';
import { fit } from './graph/camera.ts';
import { widen } from './graph/reach.ts';
import { changedByHand, settleAgain, settleOpen } from './model/open.ts';
import { canGoBack, goBack, startOver } from './model/scope.ts';
import { start as startPanel, escape } from './panel/panel.ts';
import { remove } from './panel/remove.ts';
import { start as startSidebar } from './views/sidebar.ts';
import { start as startTable } from './views/table.ts';
import { start as startSchema } from './views/schema.ts';
import { start as startViews } from './views/manage.ts';
import { startDock, toggleConsole, toggleDock } from './dock/dock.ts';
import { exportGraph, importFile } from './top/files.ts';
import { setPane, startPanes, views } from './top/panes.ts';
import { follow, linkToCanvas, share, startWithLinked } from './top/links.ts';
import { parts } from './top/shown.ts';
import { startSearch } from './top/search.ts';
import { startViewbar } from './top/viewbar.ts';
import { status } from './top/status.ts';

const EVERY = 3000; // milliseconds between looks at a part of the graph, or after a failed one
const WAIT = 25; // seconds the server may hold a look at the whole graph, until it changes
const GAP = 1000; // the fewest milliseconds between looks, even while it keeps changing

startWithLinked();
const asked = askFirst();

on('status', status);
on('status', parts);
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
startViews();
startPanes();
startSearch();
startDock();
startViewbar();

const refreshNow = () => refresh({ full: watched() });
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
auto.onchange = () => { save('auto', auto.checked); parts(); };
$('#history-open').onclick = toggleDock;

const one = () => { const [key] = state.selection; return state.selection.length === 1 && key && isVertex(key) ? key : null; };
const narrowed = () => state.visible || state.partial; // else all neighbors are there already
const expandIt = () => { const v = one(); if (v && narrowed()) void widen(v); };
const connectIt = () => { const v = one(); if (v) emit('connect', v); };
const backIt = () => { if (state.view === 'graph') goBack().catch(oops); };
const removeIt = () => { if (state.view !== 'views') void remove(state.selection); }; // nothing shows there what is selected
/** Back to exactly what the view gives. */
const reset = () => {
  if (state.view !== 'graph' || !changedByHand()) return;
  state.hidden.clear();
  if (state.prefs.hideUnconnected) setPref('hideUnconnected', false); else emit('labels');
  startOver();
};

$('#expand').onclick = expandIt;
$('#connect').onclick = connectIt;
$('#back').onclick = backIt;
$('#show-all').onclick = reset;
$('#share').onclick = share;
$('#open-full').onclick = () => { $<HTMLAnchorElement>('#open-full').href = linkToCanvas(); }; // before the browser follows it

function tools() {
  $<HTMLButtonElement>('#expand').disabled = !one() || !narrowed();
  $<HTMLButtonElement>('#connect').disabled = !one();
  $('#connect').hidden = state.info.readOnly;
  $<HTMLButtonElement>('#back').disabled = !canGoBack();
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
  s: reset,
  l: () => { if (state.view === 'graph') share(); },
  Delete: removeIt,
  Backspace: removeIt,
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
parts();
await loadInfo(asked.info); // first, since it says what to write under the vertices
const stillAsked = settleOpen();
emit('open');
await refresh(stillAsked ? { asked: asked.graph } : {});
on('status', settleAgain);
void follow();
addEventListener('hashchange', () => void follow());
const pause = (ms: number) => new Promise((r) => { setTimeout(r, ms); });
// Keep trying while disconnected, even with auto-refresh off.
const watching = () => !document.hidden && (state.error !== null || auto.checked);
for (;;) {
  if (!watching()) { await pause(EVERY); continue; }
  const hold = watched() && !state.error;
  const started = Date.now();
  const ok = await refresh(hold ? { wait: WAIT, still: watching } : {});
  if (state.error instanceof ApiError && state.error.status === 404) await loadInfo(); // the view is gone, so hear which there are
  await pause(ok && hold ? GAP - (Date.now() - started) : EVERY);
}
