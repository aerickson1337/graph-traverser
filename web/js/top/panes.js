// The three views, and the side panes of each.
import { save, saved, setView, state } from '../model/state.js';
import { $, h } from '../lib/dom.js';

// Which side panes are open in each view. The schema view has no use for either.
const panes = { graph: { left: true, right: true }, table: { left: false, right: true }, ...saved('panes', {}) };

const PANES = { left: ['‹', '›', 'Labels and layout'], right: ['›', '‹', 'Properties'] }; // to close, to open, name

export function views() {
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

export function setPane(side, shown) {
  if (!panes[state.view] || panes[state.view][side] === shown) return;
  panes[state.view][side] = shown;
  save('panes', panes);
  views();
}

export function startPanes() {
  $('#tabs').addEventListener('click', (ev) => { const v = ev.target.dataset.view; if (v) setView(v); });
  for (const side of Object.keys(PANES)) $(`#${side}-rail`).onclick = () => setPane(side, !panes[state.view][side]);
  views();
}
