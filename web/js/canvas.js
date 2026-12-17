/* global cytoscape */
import { state, on, shown, styleOf, caption, select, focus, expand, neighbors, showOnly, emit } from './store.js';
import { $, h, toast, plural } from './ui.js';

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let cy;
let syncing = false;
export const connecting = { from: null, done: null };

const look = () => [
  { selector: 'node', style: {
    'background-color': 'data(color)', shape: 'data(shape)', width: 26, height: 26, label: 'data(text)',
    color: css('--ink'), 'font-size': 11, 'font-family': 'system-ui, sans-serif', 'text-valign': 'bottom', 'text-margin-y': 4,
    'text-outline-color': css('--canvas'), 'text-outline-width': 2, 'min-zoomed-font-size': 7,
    'border-width': 0, 'overlay-opacity': 0 } },
  { selector: 'edge', style: {
    width: 1.5, 'line-color': css('--wire'), 'target-arrow-color': css('--wire'), 'target-arrow-shape': 'triangle', 'arrow-scale': 0.9,
    'curve-style': 'bezier', label: 'data(text)', 'font-size': 9, color: css('--dim'), 'font-family': 'system-ui, sans-serif',
    'text-rotation': 'autorotate', 'text-outline-color': css('--canvas'), 'text-outline-width': 2, 'min-zoomed-font-size': 8, 'overlay-opacity': 0 } },
  { selector: 'node:selected', style: { 'border-width': 3, 'border-color': css('--ink'), 'font-weight': 'bold', 'z-index': 10 } },
  { selector: 'edge:selected', style: { width: 3, 'line-color': css('--ink'), 'target-arrow-color': css('--ink'), color: css('--ink') } },
  { selector: '.faded', style: { opacity: 0.3 } },
  { selector: '.added', style: { 'underlay-color': css('--added'), 'underlay-opacity': 0.45, 'underlay-padding': 7 } },
  { selector: '.changed', style: { 'underlay-color': css('--changed'), 'underlay-opacity': 0.5, 'underlay-padding': 7 } },
  { selector: '.source', style: { 'border-width': 3, 'border-color': css('--ink'), 'border-style': 'dashed' } },
];

const visibleOnScreen = () => $('#canvas').clientWidth > 0;

export function start() {
  cy = cytoscape({ container: $('#canvas'), style: look(), minZoom: 0.05, maxZoom: 4, boxSelectionEnabled: true });
  cy.on('select unselect', () => {
    if (syncing) return;
    clearTimeout(start.t);
    start.t = setTimeout(() => select(cy.$(':selected').map((el) => el.id())), 0);
  });
  cy.on('tap', 'node', (ev) => {
    if (!connecting.from) return;
    connecting.done(ev.target.id());
  });
  cy.on('dbltap', 'node', async (ev) => {
    if (connecting.from) return;
    const key = ev.target.id();
    try {
      const more = state.visible && [...neighbors(key)].some((k) => !state.visible.has(k));
      if (state.partial || more) {
        if (await expand(key)) toast('This vertex has a lot of neighbors. Only 200 of them were added.');
      } else if (!state.visible) focus(key);
    } catch (e) { toast(e.message, 'error'); }
  });
  cy.on('dbltap', (ev) => {
    if (ev.target === cy && !state.info.readOnly) emit('new-vertex', { at: ev.position });
  });
  cy.on('mouseover', 'node, edge', () => { $('#canvas').style.cursor = 'pointer'; });
  cy.on('mouseout', 'node, edge', () => { $('#canvas').style.cursor = ''; });
  new ResizeObserver(() => { if (visibleOnScreen()) { cy.resize(); if (start.pending) arrange(); } }).observe($('#canvas'));
  $('#fit').onclick = fit;
  $('#relayout').onclick = () => arrange();
  on((what, detail) => {
    if (what === 'data') sync(detail);
    if (what === 'visible') { sync([]); if (detail?.refit) arrange(); }
    if (what === 'selection') showSelection(detail?.reveal);
    if (what === 'captions') sync([]);
    if (what === 'theme') { cy.style(look()); sync([]); }
  });
}

const MAX_FIT = 1.5; // a handful of vertices should not fill the screen

export function fit() {
  if (cy.nodes().empty()) return;
  const box = cy.elements().boundingBox();
  const zoom = Math.min(MAX_FIT, (cy.width() - 100) / box.w, (cy.height() - 100) / box.h);
  const pan = { x: cy.width() / 2 - (zoom * (box.x1 + box.x2)) / 2, y: cy.height() / 2 - (zoom * (box.y1 + box.y2)) / 2 };
  cy.animate({ zoom, pan, duration: calm ? 0 : 200 });
}

export function arrange() {
  if (!visibleOnScreen()) { start.pending = true; return; }
  start.pending = false;
  if (cy.nodes().empty()) return;
  // Fitting is left to fit(), which knows not to zoom in too far.
  cy.one('layoutstop', fit);
  cy.layout({ name: 'fcose', fit: false, animate: !calm && cy.nodes().length < 400, animationDuration: 350, randomize: true,
    nodeSeparation: 90, idealEdgeLength: 90, nodeRepulsion: 9000, packComponents: true, quality: 'default',
    numIter: cy.elements().length > 3000 ? 300 : 2500 }).run();
}

function sync(changes = []) {
  const { vertices, edges } = shown();
  const want = new Map();
  for (const v of vertices) {
    let text = caption(v);
    if (state.visible) {
      const more = [...neighbors(v.key)].filter((k) => !state.visible.has(k)).length;
      if (more) text += `  +${more}`;
    }
    want.set(v.key, { id: v.key, text, ...styleOf(v.label) });
  }
  for (const e of edges) want.set(e.key, { id: e.key, source: e.from, target: e.to, text: e.label });

  const first = cy.nodes().empty();
  const placed = new Map(changes.filter((c) => c.what === 'placed').map((c) => [c.key, c.at]));
  const fresh = [];
  syncing = true;
  cy.batch(() => {
    cy.elements().filter((el) => !want.has(el.id())).remove();
    for (const [key, data] of want) {
      const el = cy.getElementById(key);
      if (el.empty()) {
        cy.add({ group: data.source ? 'edges' : 'nodes', data, position: placed.get(key) });
        if (!data.source && !placed.has(key)) fresh.push(key);
      } else el.data(data);
    }
    if (!first) place(fresh);
  });
  syncing = false;
  if (first) cy.layout({ name: 'grid', padding: 50 }).run(); // not all in one spot until then
  // Arranging a large graph blocks the page, so let the rest of it paint first.
  if (first || fresh.length > Math.max(20, cy.nodes().length / 2)) setTimeout(arrange, 30);
  for (const c of changes) {
    if (c.what !== 'added' && c.what !== 'changed') continue;
    const el = cy.getElementById(c.key);
    el.addClass(c.what);
    setTimeout(() => el.removeClass(c.what), 4000);
  }
  showSelection();
  note(vertices.length);
}

// Puts new vertices in the nearest free spot to a neighbor, or to the middle of
// the screen, so the rest of the picture stays put.
function place(keys) {
  const box = cy.extent();
  const waiting = new Set(keys);
  const taken = cy.nodes().filter((n) => !waiting.has(n.id())).map((n) => ({ ...n.position() }));
  const free = (p) => taken.every((q) => Math.hypot(p.x - q.x, p.y - q.y) > 60);
  for (const key of keys) {
    const node = cy.getElementById(key);
    const near = node.neighborhood('node').filter((n) => !waiting.has(n.id()));
    const base = near.nonempty() ? near[0].position() : { x: (box.x1 + box.x2) / 2, y: (box.y1 + box.y2) / 2 };
    let spot = base;
    for (let i = 0; i < 2000 && !free(spot); i++) {
      const r = 60 + 12 * Math.sqrt(i) * 1.5;
      spot = { x: base.x + r * Math.cos(i * 2.4), y: base.y + r * Math.sin(i * 2.4) };
    }
    node.position(spot);
    taken.push(spot);
    waiting.delete(key);
  }
}

function showSelection(reveal) {
  const want = new Set(state.selection);
  syncing = true;
  cy.batch(() => {
    cy.elements().forEach((el) => {
      if (want.has(el.id()) !== el.selected()) el[want.has(el.id()) ? 'select' : 'unselect']();
    });
    cy.elements().removeClass('faded');
    if (want.size === 1 && !connecting.from) {
      const el = cy.$(':selected');
      if (el.nonempty()) cy.elements().not(el.closedNeighborhood()).not(el.connectedNodes()).addClass('faded');
    }
  });
  syncing = false;
  if (reveal && want.size) {
    const eles = cy.$(':selected');
    if (eles.nonempty()) cy.animate({ center: { eles }, zoom: Math.max(cy.zoom(), 0.9), duration: calm ? 0 : 250 });
  }
}

function note(count) {
  const el = $('#canvas-note');
  const parts = [];
  if (state.visible) {
    parts.push(`Showing ${count.toLocaleString('en')} of ${plural(state.vertices.size, 'loaded vertex', 'loaded vertices')}. `,
      h('button', { class: 'link', onclick: () => showOnly(null) }, 'Show all'));
  } else if (state.partial) {
    parts.push(`This graph is larger than the limit of ${state.info.limit.toLocaleString('en')}, so only part of it is loaded. Search looks at all of it.`);
  }
  if (state.edgesCut) parts.push(' It has too many edges to show them all.');
  el.replaceChildren(...parts);
  el.hidden = parts.length === 0;
  const empty = $('#canvas-empty');
  empty.hidden = !state.loaded || count > 0;
  if (empty.hidden) return;
  if (state.vertices.size) empty.replaceChildren(h('p', {}, 'Everything is hidden.'), h('button', { onclick: () => { state.hidden.clear(); emit('labels'); showOnly(null); } }, 'Show all'));
  else {
    empty.replaceChildren(h('h2', {}, 'The graph is empty'),
      h('p', {}, state.info.readOnly ? 'Vertices will appear here once something writes them.' : 'Double-click anywhere to add a vertex, or import a file.'));
  }
}

export function startConnect(from, done) {
  connecting.from = from;
  connecting.done = (key) => { stopConnect(); done(key); };
  cy.elements().removeClass('faded'); // any of them may be the target
  cy.getElementById(from).addClass('source');
  cy.autounselectify(true);
}
export function stopConnect() {
  if (!connecting.from) return;
  cy.getElementById(connecting.from).removeClass('source');
  connecting.from = connecting.done = null;
  cy.autounselectify(false);
  showSelection();
}
