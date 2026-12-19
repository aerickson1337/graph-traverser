// The schema view: a map of how labels connect, and a pane beside it on what is known about each.
import { on, save, saved, setView, state } from '../model/state.ts';
import { get } from '../lib/api.ts';
import { $, h, maybe, messageOf } from '../lib/dom.ts';
import { splitter } from '../lib/splitter.ts';
import { clearMap, drawMap, fitMap, pointOut, type Chosen } from './schema-map.ts';
import { details, overview, tools } from './schema-pane.ts';
import { open as openTable } from './table.ts';
import { generate } from './generate.ts';
import { importFile } from '../top/files.ts';
import type { Schema } from '../api.gen.ts';

let last = '';
let schema: Schema | null = null;
let chosen: Chosen | null = null; // or null for every label
let width = saved('schemaPane', 380); // of the pane, in pixels

export function start() {
  new ResizeObserver(() => { if (state.view === 'schema') { resize(width); fitMap(); } }).observe($('#view-schema'));
  on(['view', 'data', 'theme'], (_, what) => { if (state.view === 'schema') void render(what !== 'data'); });
}

function resize(to: number) {
  if (!maybe('#schema-pane')) return;
  const room = $('#view-schema').clientWidth;
  width = Math.round(Math.max(260, Math.min(room - 280, to)));
  $('#view-schema').style.setProperty('--schema-pane', `${width}px`);
  $('#schema-split').setAttribute('aria-valuenow', String(width));
}

const bar = () => splitter({ id: 'schema-split', label: 'Width of the pane', upright: true, nudge: (way) => { resize(width - 20 * way); fitMap(); }, done: () => save('schemaPane', width),
  move: (x) => { resize($('#view-schema').getBoundingClientRect().right - x - 4); fitMap(); } });

function table(kind: Chosen['kind'], label: string) {
  openTable(kind, label);
  setView('table');
}

const exists = (c: Chosen | null): c is Chosen => c !== null && schema !== null && (c.kind === 'v' ? schema.vertices : schema.edges).some((l) => l.label === c.label);

/** Shows one label in the pane and on the map, or every label (nothing). */
function choose(kind?: Chosen['kind'], label?: string) {
  const next = kind && label !== undefined ? { kind, label } : null;
  const same = JSON.stringify(next) === JSON.stringify(chosen);
  chosen = exists(next) ? next : null;
  showPane(same);
}

function showPane(keepScroll: boolean) {
  const pane = $('#schema-pane');
  if (!schema) return;
  const scroll = keepScroll ? pane.scrollTop : 0;
  pane.replaceChildren(tools(),
    schema.sampled ? h('p', { class: 'notice' }, `Counts are exact. Property details come from the first ${state.info.limit.toLocaleString('en')} elements of each label.`) : '',
    ...(chosen ? details(schema, chosen, { choose, table }) : overview(schema, choose)));
  pane.scrollTop = scroll;
  pointOut(chosen);
}

async function render(force: boolean) {
  const root = $('#view-schema');
  if (!root.firstChild) root.append(h('p', { class: 'card bar quiet' }, h('span', { class: 'spinner' }), 'Reading the schema…'));
  let s: Schema;
  try { s = await get('schema'); } catch (e) { root.replaceChildren(h('p', { class: 'card error pad' }, messageOf(e))); return; }
  const sig = JSON.stringify(s);
  if (!force && sig === last) return;
  last = sig;
  schema = s;
  clearMap();
  if (!s.vertices.length) {
    root.replaceChildren(h('div', { class: 'card empty-graph' },
      h('h2', {}, 'The graph is empty'),
      h('p', { class: 'quiet' }, `So there is no schema yet. ${fill()}`),
      (state.info.generate || state.info.import) && h('div', { class: 'buttons' },
        state.info.generate && h('button', { class: 'primary', onclick: () => { void generate(true); } }, 'Generate test data…'),
        state.info.import && h('button', { class: state.info.generate ? '' : 'primary', onclick: () => { void importFile(); } }, 'Import a file…'))));
    return;
  }
  const scroll = maybe('#schema-pane')?.scrollTop ?? 0;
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

/** What the empty Schema view says this user can do about it. */
function fill() {
  const { readOnly, generate: gen, import: imp } = state.info;
  if (readOnly) return 'This viewer is read-only.';
  if (gen && imp) return 'Fill it with made-up data from a schema file, or import a graph.';
  if (gen) return 'Fill it with made-up data from a schema file.';
  if (imp) return 'Import a graph to fill it.';
  return 'Add vertices in the Graph view; importing and test data are not open to you here.';
}
