// The tabs, and the side panes of each.
import { canvasOnly, on, save, saved, setView, state } from '../model/state.ts';
import { creating } from '../panel/create.ts';
import { escape, idle } from '../panel/panel.ts';
import { $, h } from '../lib/dom.ts';
import type { View } from '../model/types.ts';

type Side = 'left' | 'right';

// Which side panes are open in each view. The Schema and Views tabs have no use for either. The table
// lists its own labels, and has the pane on the right for what is selected or being made.
const panes: Partial<Record<View, Record<Side, boolean>>> = { ...saved<Partial<Record<View, Record<Side, boolean>>>>('panes', {}), table: undefined };
panes.graph ??= { left: true, right: true };

const DOUBLE = 300; // milliseconds in which a second tap makes a double one

let labels = false; // whether the left pane is open where there is only room for one, below the canvas
let later: ReturnType<typeof setTimeout> | undefined;

/** Whether a side pane is open, and undefined where the view has none. */
function isOpen(side: Side): boolean | undefined {
  if (canvasOnly) return undefined;
  if (side === 'right' && state.view === 'graph' && state.info.readOnly && idle()) return undefined; // it would have nothing to offer
  if (state.view !== 'table') return panes[state.view]?.[side];
  return side === 'right' && (state.selection.length > 0 || creating()) ? true : undefined;
}

const PANES: Record<Side, [string, string, string]> = { left: ['‹', '›', 'Labels and layout'], right: ['›', '‹', 'Properties'] }; // to close, to open, name

const VIEWS: View[] = ['graph', 'table', 'schema', 'views'];

export function views() {
  for (const v of VIEWS) {
    $(`#view-${v}`).hidden = v !== state.view;
    $(`#tabs [data-view=${v}]`).toggleAttribute('aria-current', v === state.view);
  }
  $<HTMLSelectElement>('#tab-pick').value = state.view;
  for (const [side, [close, open, what]] of Object.entries(PANES) as [Side, [string, string, string]][]) {
    const shown = isOpen(side);
    const rail = $(`#${side}-rail`);
    $(`#${side}`).hidden = !shown;
    rail.hidden = shown === undefined;
    rail.replaceChildren(h('span', { class: 'arrow', 'aria-hidden': 'true' }, shown ? close : open), shown ? '' : h('span', { class: 'what' }, what));
    rail.setAttribute('aria-expanded', String(Boolean(shown)));
    rail.title = `${shown ? 'Hide' : 'Show'} ${what.toLowerCase()}`;
    rail.setAttribute('aria-label', rail.title);
  }
  const sheet = labels && state.view === 'graph';
  $('#right').classList.toggle('idle', idle());
  $('#left').classList.toggle('sheet', sheet);
  if (sheet) $('#left').hidden = false;
  $('#labels-toggle').setAttribute('aria-expanded', String(sheet));
}

/**
 * What is selected is shown on the right, even where that pane was folded. One that
 * opens moves the canvas, so it waits until a second tap would no longer count.
 */
function follow() {
  clearTimeout(later);
  if (state.view === 'graph' && state.selection.length && panes.graph) {
    panes.graph.right = true;
    labels = false;
    save('panes', panes);
    if ($('#right').matches('[hidden], .idle')) { later = setTimeout(views, DOUBLE); return; }
  }
  views();
}

export function setPane(side: Side, shown: boolean) {
  const these = panes[state.view];
  if (!these || these[side] === shown) return;
  these[side] = shown;
  if (shown) labels = false;
  save('panes', panes);
  views();
}

export function startPanes() {
  $('#tabs').addEventListener('click', (ev) => {
    const v = (ev.target as HTMLElement).dataset['view'];
    if (VIEWS.includes(v as View)) setView(v as View);
  });
  for (const side of ['left', 'right'] as const) $(`#${side}-rail`).onclick = () => { if (state.view === 'table') escape(); else setPane(side, !panes[state.view]?.[side]); };
  $<HTMLSelectElement>('#tab-pick').onchange = (ev) => setView((ev.currentTarget as HTMLSelectElement).value as View);
  $('#labels-toggle').onclick = () => { labels = !labels; views(); };
  on('selection', follow);
  on(['panel', 'form', 'gone'], views);
  let was = state.info.readOnly;
  on('status', () => { if (was !== state.info.readOnly) { was = state.info.readOnly; views(); } });
  const more = $('#more');
  const unfold = (open: boolean) => more.setAttribute('aria-expanded', String(open));
  more.onclick = () => unfold(more.getAttribute('aria-expanded') !== 'true');
  $('#top .actions').addEventListener('click', (ev) => { if ((ev.target as HTMLElement).closest('button:not(#theme)')) unfold(false); }); // its work shows below
  views();
}
