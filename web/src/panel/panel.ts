// Decides what the pane on the right shows.
import { element, emit, isVertex, on, state } from '../model/state.ts';
import { select } from '../model/scope.ts';
import { edgesOf } from '../model/catalog.ts';
import { toast } from '../lib/dom.ts';
import { cancel, connect, creating, drawForm, leave, newVertex } from './create.ts';
import { drawDrift, drawElement } from './element.ts';
import { drawMany, drawNothing } from './overview.ts';
import { drawGone, timesChanged } from './past.ts';
import { pane } from './parts.ts';
import { grow } from './properties.ts';
import type { Entry } from '../model/types.ts';

let shownSig = '';

let gone: Entry | null = null; // the removal, as the history has it, of an element to look back at

/** Whether there is nothing to show but what one could do. */
export const idle = () => !creating() && !state.selection.length && !gone;

export function start() {
  on('new-vertex', (how) => newVertex(how));
  on('connect', connect);
  on('connect-cancel', cancel);
  on('selection', () => { gone = null; if (state.selection.length) leave(); render(); });
  on('gone', (entry) => { leave(); gone = entry; render(); });
  on('panel', () => render());
  on('data', dropOrphans);
  on(['data', 'status', 'visible', 'view', 'history'], () => render(false));
  new ResizeObserver(() => pane().querySelectorAll('textarea.unmeasured').forEach((el) => grow(el as HTMLElement))).observe(pane());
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
  const el = sel.length === 1 && sel[0] ? element(sel[0]) : undefined;
  const draft = el && state.drafts.get(el.key);
  const sig = JSON.stringify([sel, el, Boolean(draft), state.drafts.size, state.info.readOnly, state.view, state.partial || state.visible !== null, el && isVertex(el.key) ? edgesOf(el.key).length : 0, el && timesChanged(el.key), gone?.change.key]);
  if (!force && sig === shownSig) return;
  if (!force && el && draft) { drawDrift(el, draft); return; }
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
