/* global cytoscape */
import { state, on, saved, save, styleOf, setView } from './store.js';
import { get } from './api.js';
import { $, h, swatch, plural } from './ui.js';
import { open as openTable } from './table.js';

let cy;
let last = '';
let share = saved('schemaShare', 62); // how much of the view the map takes, in percent

function fit() {
  if (!cy) return;
  cy.resize();
  cy.fit(undefined, 30);
  if (cy.zoom() > 1.3) { cy.zoom(1.3); cy.center(); }
}

function resize(to) {
  share = Math.max(15, Math.min(88, to));
  $('#schema-map').style.height = `${share}%`;
  $('#schema-split').setAttribute('aria-valuenow', String(Math.round(share)));
  fit();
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

export function start() {
  new ResizeObserver(() => { if (state.view === 'schema') fit(); }).observe($('#view-schema'));
  on((what) => { if (state.view === 'schema' && ['view', 'data', 'theme'].includes(what)) render(what !== 'data'); });
}

async function render(force) {
  const root = $('#view-schema');
  if (!root.firstChild) root.append(h('p', { class: 'bar quiet' }, h('span', { class: 'spinner' }), 'Reading the schema…'));
  let s;
  try { s = await get('schema'); } catch (e) { root.replaceChildren(h('p', { class: 'error pad' }, e.message)); return; }
  const sig = JSON.stringify(s);
  if (!force && sig === last) return;
  last = sig;
  const goTo = (kind, label) => { openTable(kind, label); setView('table'); };
  const card = (kind) => (l) => h('section', { class: 'schema-label' },
    h('h3', {}, kind === 'v' ? swatch(styleOf(l.label)) : h('span', { class: 'wire' }), h('button', { class: 'link', onclick: () => goTo(kind, l.label) }, l.label), h('span', { class: 'n' }, l.count.toLocaleString('en'))),
    l.props.length ? h('table', {}, h('tbody', {}, l.props.map((p) => {
      const types = Object.entries(p.types).sort((a, b) => b[1] - a[1]);
      return h('tr', {}, h('td', {}, p.key), h('td', {}, types.map(([t, n]) => (types.length > 1 ? `${t} (${n})` : t)).join(', '), p.multi && ' (several values)',
        types.length > 1 && h('span', { class: 'warn', title: 'The same property is stored with more than one type' }, ' ⚠ mixed types')),
      h('td', { class: 'quiet' }, p.on === l.seen ? 'on all' : `on ${p.on} of ${l.seen}`));
    }))) : h('p', { class: 'quiet' }, 'No properties.'));
  const lists = h('div', { id: 'schema-lists' },
    s.sampled ? h('p', { class: 'notice' }, `Counts are exact. Property details come from the first ${state.info.limit.toLocaleString('en')} elements of each label.`) : '',
    h('div', { class: 'schema-cols' },
      h('div', {}, h('h2', {}, plural(s.vertices.length, 'vertex label')), s.vertices.map(card('v'))),
      h('div', {}, h('h2', {}, plural(s.edges.length, 'edge label')), s.edges.map(card('e'))),
      h('div', {}, h('h2', {}, 'Connections'), h('table', { class: 'connections' }, h('tbody', {}, s.connections.map((c) => h('tr', {},
        h('td', {}, swatch(styleOf(c.from)), c.from), h('td', { class: 'quiet' }, `${c.edge} →`), h('td', {}, swatch(styleOf(c.to)), c.to), h('td', { class: 'num' }, c.count.toLocaleString('en')))))))));
  const scroll = $('#schema-lists')?.scrollTop ?? 0;
  if (s.vertices.length) {
    root.replaceChildren(h('div', { id: 'schema-map', role: 'img', 'aria-label': 'Map of how labels connect' }, h('button', { id: 'schema-fit', onclick: fit }, 'Fit')), splitter(), lists);
    resize(share);
  } else root.replaceChildren(h('p', { class: 'quiet pad' }, 'The graph is empty, so there is no schema yet.'));
  lists.scrollTop = scroll;
  cy?.destroy();
  cy = null;
  if (!s.vertices.length) return;
  const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  cy = cytoscape({ container: $('#schema-map'), autounselectify: true, minZoom: 0.1, maxZoom: 3,
    elements: [...s.vertices.map((l) => ({ data: { id: `v${l.label}`, text: `${l.label} (${l.count.toLocaleString('en')})`, ...styleOf(l.label) } })),
      ...s.connections.map((c, i) => ({ data: { id: `c${i}`, source: `v${c.from}`, target: `v${c.to}`, text: c.edge } }))].filter((e, _, all) => !e.data.source || [e.data.source, e.data.target].every((id) => all.some((x) => x.data.id === id))),
    style: [
      { selector: 'node', style: { 'background-color': 'data(color)', shape: 'data(shape)', width: 30, height: 30, label: 'data(text)', color: css('--ink'), 'font-family': 'system-ui, sans-serif', 'font-size': 12, 'text-valign': 'bottom', 'text-margin-y': 5, 'text-outline-color': css('--canvas'), 'text-outline-width': 2 } },
      { selector: 'edge', style: { width: 1.5, 'line-color': css('--wire'), 'target-arrow-color': css('--wire'), 'target-arrow-shape': 'triangle', 'curve-style': 'bezier', label: 'data(text)', 'font-size': 10, 'font-family': 'system-ui, sans-serif', color: css('--dim'), 'text-rotation': 'autorotate', 'text-outline-color': css('--canvas'), 'text-outline-width': 2 } }],
    layout: { name: 'fcose', animate: false, padding: 30, nodeSeparation: 120, idealEdgeLength: 130 } });
  fit();
  cy.on('tap', 'node', (ev) => goTo('v', ev.target.id().slice(1)));
}
