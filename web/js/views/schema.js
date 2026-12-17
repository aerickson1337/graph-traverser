// The schema view: a map, and what is known about each label.
import { on, save, saved, setView, state } from '../model/state.js';
import { styleOf } from '../model/look.js';
import { get } from '../lib/api.js';
import { $, h, plural, swatch, toast } from '../lib/dom.js';
import { download } from '../top/files.js';
import { generate } from './generate.js';
import { clearMap, drawMap, fitMap } from './schema-map.js';
import { open as openTable } from './table.js';

let last = '';
let share = saved('schemaShare', 62); // how much of the view the map takes, in percent

export function start() {
  new ResizeObserver(() => { if (state.view === 'schema') fitMap(); }).observe($('#view-schema'));
  on((what) => { if (state.view === 'schema' && ['view', 'data', 'theme'].includes(what)) render(what !== 'data'); });
}

function resize(to) {
  share = Math.max(15, Math.min(85, to));
  $('#schema-map').style.height = `${share}%`;
  $('#schema-split').setAttribute('aria-valuenow', String(Math.round(share)));
  fitMap();
}

function splitter() {
  let held = false;
  const done = () => { held = false; save('schemaShare', share); };
  return h('div', { id: 'schema-split', role: 'separator', tabIndex: 0, title: 'Drag to resize', 'aria-label': 'Size of the map', 'aria-orientation': 'horizontal',
    onpointerdown: (ev) => { held = true; ev.target.setPointerCapture(ev.pointerId); ev.preventDefault(); },
    onpointermove: (ev) => {
      if (!held) return;
      const box = $('#view-schema').getBoundingClientRect();
      resize((100 * (ev.clientY - box.top)) / box.height);
    },
    onpointerup: done,
    onpointercancel: done,
    onkeydown: (ev) => {
      const step = { ArrowUp: -5, ArrowDown: 5 }[ev.key];
      if (step) { ev.preventDefault(); resize(share + step); done(); }
    } });
}

function goTo(kind, label) {
  openTable(kind, label);
  setView('table');
}

function propRow(p, seen) {
  const types = Object.entries(p.types).sort((a, b) => b[1] - a[1]);
  const mixed = types.length > 1;
  return h('tr', {}, h('td', {}, p.key),
    h('td', {}, types.map(([t, n]) => (mixed ? `${t} (${n})` : t)).join(', '), p.multi && ' (several values)',
      mixed && h('span', { class: 'warn', title: 'The same property is stored with more than one type' }, ' ⚠ mixed types')),
    h('td', { class: 'quiet' }, p.on === seen ? 'on all' : `on ${p.on} of ${seen}`));
}

const card = (kind) => (l) => h('section', { class: 'schema-label' },
  h('h3', {}, kind === 'v' ? swatch(styleOf(l.label)) : h('span', { class: 'wire' }), h('button', { class: 'link', onclick: () => goTo(kind, l.label) }, l.label), h('span', { class: 'n' }, l.count.toLocaleString('en'))),
  l.props.length ? h('table', {}, h('tbody', {}, l.props.map((p) => propRow(p, l.seen)))) : h('p', { class: 'quiet' }, 'No properties.'));

const connection = (c) => h('tr', {}, h('td', {}, swatch(styleOf(c.from)), c.from), h('td', { class: 'quiet' }, `${c.edge} →`), h('td', {}, swatch(styleOf(c.to)), c.to), h('td', { class: 'num' }, c.count.toLocaleString('en')));

const tools = (empty) => h('div', { class: 'schema-tools' },
  !empty && h('button', { title: 'Download the labels, properties and types, without any values', onclick: () => download('export/schema').catch((e) => toast(e.message, 'error')) }, 'Export schema'),
  !state.info.readOnly && h('button', { title: 'Fill the graph with made-up elements that fit a schema', onclick: () => generate(empty) }, 'Generate test data…'));

async function render(force) {
  const root = $('#view-schema');
  if (!root.firstChild) root.append(h('p', { class: 'bar quiet' }, h('span', { class: 'spinner' }), 'Reading the schema…'));
  let s;
  try { s = await get('schema'); } catch (e) { root.replaceChildren(h('p', { class: 'error pad' }, e.message)); return; }
  const sig = JSON.stringify(s);
  if (!force && sig === last) return;
  last = sig;
  clearMap();
  if (!s.vertices.length) {
    root.replaceChildren(h('div', { class: 'pad' }, h('p', { class: 'quiet' }, 'The graph is empty, so there is no schema yet.'), tools(true)));
    return;
  }
  const scroll = $('#schema-lists')?.scrollTop ?? 0;
  const lists = h('div', { id: 'schema-lists' },
    s.sampled ? h('p', { class: 'notice' }, `Counts are exact. Property details come from the first ${state.info.limit.toLocaleString('en')} elements of each label.`) : '',
    h('div', { class: 'schema-cols' },
      h('div', {}, h('h2', {}, plural(s.vertices.length, 'vertex label')), s.vertices.map(card('v'))),
      h('div', {}, h('h2', {}, plural(s.edges.length, 'edge label')), s.edges.map(card('e'))),
      h('div', {}, h('h2', {}, 'Connections'), h('table', { class: 'connections' }, h('tbody', {}, s.connections.map(connection))))));
  root.replaceChildren(h('div', { id: 'schema-map', role: 'img', 'aria-label': 'Map of how labels connect' }, h('button', { id: 'schema-fit', onclick: fitMap }, 'Fit')), tools(false), splitter(), lists);
  resize(share);
  lists.scrollTop = scroll;
  drawMap($('#schema-map'), s, (label) => goTo('v', label));
}
