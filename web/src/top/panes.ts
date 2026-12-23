// The tabs, and the side panes of each.
import { on, save, saved, setView, state } from '../model/state.ts';
import { creating } from '../panel/create.ts';
import { escape } from '../panel/panel.ts';
import { $, h } from '../lib/dom.ts';
import type { View } from '../model/types.ts';

type Side = 'left' | 'right';

// Which side panes are open in each view. The Schema and Views tabs have no use for either. The table
// lists its own labels, and has the pane on the right for what is selected or being made.
const panes: Partial<Record<View, Record<Side, boolean>>> = { ...saved<Partial<Record<View, Record<Side, boolean>>>>('panes', {}), table: undefined };
panes.graph ??= { left: true, right: true };

/** Whether a side pane is open, and undefined where the view has none. */
function isOpen(side: Side): boolean | undefined {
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
}

export function setPane(side: Side, shown: boolean) {
  const these = panes[state.view];
  if (!these || these[side] === shown) return;
  these[side] = shown;
  save('panes', panes);
  views();
}

export function startPanes() {
  $('#tabs').addEventListener('click', (ev) => {
    const v = (ev.target as HTMLElement).dataset['view'];
    if (VIEWS.includes(v as View)) setView(v as View);
  });
  for (const side of ['left', 'right'] as const) $(`#${side}-rail`).onclick = () => { if (state.view === 'table') escape(); else setPane(side, !panes[state.view]?.[side]); };
  on(['selection', 'panel', 'form'], () => { if (state.view === 'table') views(); });
  // What is selected is shown on the right, even where that pane was folded.
  on('selection', () => { if (state.view === 'graph' && state.selection.length) setPane('right', true); });
  views();
}
