// The schema view: a map of how labels connect, and a pane beside it on what is known about each.
import { on, save, saved, setView, state } from '../model/state.js';
import { get } from '../lib/api.js';
import { $, h } from '../lib/dom.js';
import { splitter } from '../lib/splitter.js';
import { clearMap, drawMap, fitMap, pointOut } from './schema-map.js';
import { details, overview, tools } from './schema-pane.js';
import { open as openTable } from './table.js';

let last = '';
let schema = null;
let chosen = null; // { kind: 'v' or 'e', label }, or null for every label
let width = saved('schemaPane', 380); // of the pane, in pixels

export function start() {
  new ResizeObserver(() => { if (state.view === 'schema') { resize(width); fitMap(); } }).observe($('#view-schema'));
  on((what) => { if (state.view === 'schema' && ['view', 'data', 'theme'].includes(what)) render(what !== 'data'); });
}

function resize(to) {
  const pane = $('#schema-pane');
  if (!pane) return;
  const room = $('#view-schema').clientWidth;
  width = Math.round(Math.max(260, Math.min(room - 280, to)));
  $('#view-schema').style.setProperty('--schema-pane', `${width}px`);
  $('#schema-split').setAttribute('aria-valuenow', String(width));
}

const bar = () => splitter({ id: 'schema-split', label: 'Width of the pane', upright: true, nudge: (way) => { resize(width - 20 * way); fitMap(); }, done: () => save('schemaPane', width),
  move: (x) => { resize($('#view-schema').getBoundingClientRect().right - x - 4); fitMap(); } });

function table(kind, label) {
  openTable(kind, label);
  setView('table');
}

const exists = (c) => c && (c.kind === 'v' ? schema.vertices : schema.edges).some((l) => l.label === c.label);

/** Shows one label in the pane and on the map, or every label (nothing). */
function choose(kind, label) {
  const next = kind ? { kind, label } : null;
  const same = JSON.stringify(next) === JSON.stringify(chosen);
  chosen = exists(next) ? next : null;
  showPane(same);
}

function showPane(keepScroll) {
  const pane = $('#schema-pane');
  const scroll = keepScroll ? pane.scrollTop : 0;
  pane.replaceChildren(tools(false),
    schema.sampled ? h('p', { class: 'notice' }, `Counts are exact. Property details come from the first ${state.info.limit.toLocaleString('en')} elements of each label.`) : '',
    ...(chosen ? details(schema, chosen, { choose, table }) : overview(schema, choose)));
  pane.scrollTop = scroll;
  pointOut(chosen);
}

async function render(force) {
  const root = $('#view-schema');
  if (!root.firstChild) root.append(h('p', { class: 'card bar quiet' }, h('span', { class: 'spinner' }), 'Reading the schema…'));
  let s;
  try { s = await get('schema'); } catch (e) { root.replaceChildren(h('p', { class: 'card error pad' }, e.message)); return; }
  const sig = JSON.stringify(s);
  if (!force && sig === last) return;
  last = sig;
  schema = s;
  clearMap();
  if (!s.vertices.length) {
    root.replaceChildren(h('div', { class: 'card pad' }, h('p', { class: 'quiet' }, 'The graph is empty, so there is no schema yet.'), tools(true)));
    return;
  }
  const scroll = $('#schema-pane')?.scrollTop ?? 0;
  if (!exists(chosen)) chosen = null;
  root.replaceChildren(
    h('div', { id: 'schema-map', class: 'card', role: 'img', 'aria-label': 'Map of how labels connect. Click a label to see what is known about it.' }, h('button', { id: 'schema-fit', onclick: fitMap }, 'Fit')),
    bar(),
    h('aside', { id: 'schema-pane', class: 'card', 'aria-label': 'Labels' }));
  resize(width);
  drawMap($('#schema-map'), s, choose);
  showPane(false);
  $('#schema-pane').scrollTop = scroll;
}
