// The three views, and the side panes of each.
import { save, saved, setView, state } from '../model/state.ts';
import { $, h } from '../lib/dom.ts';
import type { View } from '../model/types.ts';

type Side = 'left' | 'right';

// Which side panes are open in each view. The schema view has no use for either.
const panes: Partial<Record<View, Record<Side, boolean>>> = { graph: { left: true, right: true }, table: { left: false, right: true }, ...saved('panes', {}) };

const PANES: Record<Side, [string, string, string]> = { left: ['‹', '›', 'Labels and layout'], right: ['›', '‹', 'Properties'] }; // to close, to open, name

const VIEWS: View[] = ['graph', 'table', 'schema'];

export function views() {
  for (const v of VIEWS) {
    $(`#view-${v}`).hidden = v !== state.view;
    $(`#tabs [data-view=${v}]`).toggleAttribute('aria-current', v === state.view);
  }
  for (const [side, [close, open, what]] of Object.entries(PANES) as [Side, [string, string, string]][]) {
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
  for (const side of ['left', 'right'] as const) $(`#${side}-rail`).onclick = () => setPane(side, !panes[state.view]?.[side]);
  views();
}
