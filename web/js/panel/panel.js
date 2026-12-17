// Decides what the pane on the right shows.
import { element, emit, isVertex, on, state } from '../model/state.js';
import { select } from '../model/scope.js';
import { edgesOf } from '../model/catalog.js';
import { toast } from '../lib/dom.js';
import { cancel, connect, creating, drawForm, leave, newVertex } from './create.js';
import { drawDrift, drawElement } from './element.js';
import { drawMany, drawNothing } from './overview.js';
import { drawGone, timesChanged } from './past.js';
import { pane } from './parts.js';
import { grow } from './properties.js';

let shownSig = '';

let gone = null; // the removal, as the history has it, of an element to look back at

export function start() {
  on((what, detail) => {
    if (what === 'new-vertex') newVertex(detail);
    if (what === 'connect') connect(detail);
    if (what === 'connect-cancel') cancel();
    if (what === 'selection') { gone = null; if (state.selection.length) leave(); render(); }
    if (what === 'gone') { leave(); gone = detail; render(); }
    if (what === 'panel') render();
    if (what === 'data') dropOrphans();
    if (['data', 'status', 'visible', 'view', 'history'].includes(what)) render(false);
  });
  new ResizeObserver(() => pane().querySelectorAll('textarea.unmeasured').forEach(grow)).observe(pane());
  addEventListener('beforeunload', (ev) => { if (state.drafts.size) ev.preventDefault(); });
  render();
}

/** Unsaved edits of an element that is gone cannot be saved any more. */
function dropOrphans() {
  for (const [key, d] of state.drafts) {
    if (element(key)) continue;
    state.drafts.delete(key);
    toast(`“${d.name}” was deleted from the graph, and your unsaved edits with it.`, 'error');
  }
}

/** Draws the pane. Without force, only if something in it changed, so typing and focus survive a refresh. */
function render(force = true) {
  if (creating()) {
    if (force) { emit('form'); drawForm(); }
    return;
  }
  const sel = state.selection;
  const el = sel.length === 1 ? element(sel[0]) : null;
  const draft = el && state.drafts.get(el.key);
  const sig = JSON.stringify([sel, el, Boolean(draft), state.drafts.size, state.info.readOnly, state.view, state.partial || state.visible !== null, el && isVertex(el.key) ? edgesOf(el.key).length : 0, el && timesChanged(el.key), gone?.change.key]);
  if (!force && sig === shownSig) return;
  if (!force && draft) { drawDrift(el, draft); return; }
  shownSig = sig;
  if (el) drawElement(el);
  else if (sel.length) drawMany(sel);
  else if (gone) drawGone(gone);
  else drawNothing();
}

/** Escape: leave whatever is being made, or clear the selection. */
export function escape() {
  if (creating()) cancel(); else if (state.selection.length || gone) select([]);
}
