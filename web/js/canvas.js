/* global cytoscape */
import { state, on, shown, styleOf, caption, select, explore, expand, neighbors, showOnly, setPref, emit } from './store.js';
import * as connect from './connect.js';
import { relabel } from './labels.js';
import { $, h, toast, plural } from './ui.js';

const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
let cy;
let syncing = false;
let wide = true; // whether the last sync had everything on the canvas
let home = new Map(); // where everything was before the view was narrowed
let scattered = false; // whether a narrowed view was arranged, so places are no longer those

// With thousands of edges, curves and arrows take long to draw and cannot be told
// apart anyway. The ones that are selected or labeled still have them.
let plain = false;

const look = () => [
  { selector: 'node', style: {
    'background-color': 'data(color)', shape: 'data(shape)', width: 26, height: 26,
    color: css('--ink'), 'font-size': 'data(font)', 'font-family': 'system-ui, sans-serif', 'text-valign': 'bottom', 'text-margin-y': 4,
    'text-outline-color': css('--canvas'), 'text-outline-width': 2, 'min-zoomed-font-size': 7,
    'border-width': 0, 'overlay-opacity': 0 } },
  { selector: 'edge', style: {
    width: 1.5, 'line-color': css('--wire'), 'target-arrow-color': css('--wire'), 'target-arrow-shape': 'triangle', 'arrow-scale': 0.9,
    'curve-style': plain ? 'haystack' : 'bezier', 'haystack-radius': 0, 'font-size': 'data(font)', color: css('--dim'), 'font-family': 'system-ui, sans-serif',
    'text-rotation': 'autorotate', 'text-outline-color': css('--canvas'), 'text-outline-width': 2, 'min-zoomed-font-size': 8, 'overlay-opacity': 0 } },
  { selector: '.named, .hover', style: { label: 'data(text)', 'z-index': 5 } },
  { selector: 'edge.named, edge.hover, edge:selected', style: { 'curve-style': 'bezier' } },
  { selector: 'node:selected', style: { 'border-width': 3, 'border-color': css('--ink'), 'font-weight': 'bold', 'z-index': 10 } },
  { selector: 'edge:selected', style: { width: 3, 'line-color': css('--ink'), 'target-arrow-color': css('--ink'), color: css('--ink') } },
  { selector: '.faded', style: { opacity: 0.3 } },
  { selector: '.added', style: { 'underlay-color': css('--added'), 'underlay-opacity': 0.45, 'underlay-padding': 7 } },
  { selector: '.changed', style: { 'underlay-color': css('--changed'), 'underlay-opacity': 0.5, 'underlay-padding': 7 } },
  { selector: '.source', style: { 'border-width': 3, 'border-color': css('--ink'), 'border-style': 'dashed' } },
  { selector: '.target', style: { 'border-width': 4, 'border-color': css('--ink'), 'z-index': 10 } },
];

const visibleOnScreen = () => $('#canvas').clientWidth > 0;

async function open(key) {
  try {
    const cut = state.visible ? await expand(key) : await explore(key);
    if (cut) toast('This vertex has a lot of neighbors. Only 200 of them were added.');
  } catch (e) { toast(e.message, 'error'); }
}

export function start() {
  cy = cytoscape({ container: $('#canvas'), style: look(), minZoom: 0.05, maxZoom: 4, boxSelectionEnabled: true });
  cy.on('select unselect', () => {
    if (syncing) return;
    clearTimeout(start.t);
    start.t = setTimeout(() => select(cy.$(':selected').map((el) => el.id())), 0);
  });
  connect.start(cy);
  // The second half of a double click on an edge's target is not a double click.
  const drawing = () => connect.connecting.from || Date.now() - connect.connecting.endedAt < 400;
  // The browser's own double click keeps time even when a large graph is slow to
  // respond to the first one. Touch has only dbltap. Where both come, both
  // come after the same second tap, and one counts.
  let tapped = null;
  let used = false;
  const twice = () => {
    if (!tapped || used || drawing()) return;
    used = true;
    if (tapped.target !== cy) { if (tapped.target.isNode()) open(tapped.target.id()); } else if (!state.info.readOnly) emit('new-vertex', { at: tapped.position });
  };
  cy.on('tap', (ev) => { tapped = ev; used = false; });
  cy.on('dbltap', twice);
  $('#canvas').addEventListener('dblclick', twice);
  cy.on('mouseover', 'node, edge', (ev) => {
    $('#canvas').style.cursor = 'pointer';
    if (!ev.target.hasClass('named')) ev.target.data({ grow: 0, font: 11 * Math.max(1, 1 / cy.zoom()) });
    ev.target.addClass('hover');
  });
  cy.on('mouseout', 'node, edge', (ev) => { $('#canvas').style.cursor = ''; ev.target.removeClass('hover'); });
  cy.on('viewport', labelsLater);
  new ResizeObserver(() => { if (visibleOnScreen()) { cy.resize(); if (start.pending) arrange(); } }).observe($('#canvas'));
  $('#fit').onclick = fit;
  $('#relayout').onclick = () => arrange();
  on((what, detail) => {
    if (what === 'data') sync(detail);
    if (what === 'visible') redraw(detail);
    if (what === 'busy') busy(detail);
    if (what === 'status' && state.error && !state.loaded) busy(null); // the banner says why
    if (what === 'selection') {
      if (state.prefs.hideUnconnected) sync([], { still: true }); // the selected vertex is always shown
      showSelection(detail?.reveal);
    }
    if (what === 'connected') showSelection();
    if (what === 'captions') sync([]);
    if (what === 'theme') { cy.style(look()); sync([]); }
  });
}

const MAX_FIT = 1.5; // a handful of vertices should not fill the screen

export function fit() {
  if (cy.nodes().nonempty()) cy.animate({ ...fitted(), duration: calm ? 0 : 200 });
}

/** The view that has these positions in the middle, and all of them on screen. */
function framing(at, zoomFor) {
  // Cytoscape's own boxes count labels too, and those can be many times the size of a vertex.
  const [xs, ys] = [at.map((p) => p.x), at.map((p) => p.y)];
  const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const zoom = zoomFor(x2 - x1 + 26, y2 - y1 + 26);
  return { zoom, pan: { x: cy.width() / 2 - (zoom * (x1 + x2)) / 2, y: cy.height() / 2 - (zoom * (y1 + y2)) / 2 } };
}

const fitted = () => framing(cy.nodes().map((n) => n.position()), (width, height) => Math.max(0.05, Math.min(MAX_FIT, (cy.width() - 110) / width, (cy.height() - 110) / height)));

/* ---- saying that something is going on ---- */

/** Shows the spinner with a text, or with null takes it away. */
function busy(text, done = '') {
  clearTimeout(busy.t);
  const el = $('#busy');
  if (text || done) $('#busy-text').textContent = text || done;
  el.classList.toggle('done', !text);
  el.hidden = !text && !done;
  if (!text && done) busy.t = setTimeout(() => { el.hidden = true; }, 1800);
  $('#canvas').classList.toggle('waiting', Boolean(text));
  $('#relayout').disabled = Boolean(text);
}

const large = () => state.vertices.size + state.edges.size > 1500;
// Time for the browser to show the spinner, before work that holds up the page.
const painted = () => new Promise((r) => { setTimeout(r, 100); requestAnimationFrame(() => setTimeout(r, 0)); });

async function redraw({ refit, slow } = {}) {
  const back = refit && !state.visible;
  if (large() && (refit || slow)) {
    busy(back ? 'Bringing back the whole graph…' : 'Updating…');
    await painted();
  }
  const known = sync([]);
  if (back && known) { busy(null); cy.resize(); fit(); } else if (refit) arrange();
  else if (!arrange.running) busy(null);
}

/* ---- layout ---- */

let worker = null;

function ask(message) {
  // Only one layout counts, the last. Stopping the worker is the one way to stop the others.
  if (arrange.running) { worker.terminate(); worker = null; }
  worker ??= new Worker('js/layout.worker.js');
  arrange.running = true;
  return new Promise((resolve, reject) => {
    const end = (f) => (ev) => { arrange.running = false; f(ev); };
    worker.onmessage = end((ev) => resolve(ev.data.points));
    worker.onerror = end((ev) => { worker = null; reject(new Error(`The layout failed: ${ev.message}`)); });
    worker.postMessage(message);
  });
}

/** Lays the graph out. keep starts from where things are, so they move less. */
export async function arrange({ keep = false } = {}) {
  if (!visibleOnScreen()) { start.pending = true; return; }
  start.pending = false;
  clearTimeout(arrange.t);
  if (cy.nodes().empty()) { busy(null); return; }
  cy.resize();
  const count = cy.nodes().length;
  const blank = $('#canvas').classList.contains('blank');
  // Small graphs are done before a spinner would be of any use.
  if (!$('#busy').hidden || cy.elements().length > 1500) busy(`Arranging ${plural(count, 'vertex', 'vertices')}…`);
  else arrange.t = setTimeout(() => busy(`Arranging ${plural(count, 'vertex', 'vertices')}…`), 250);
  const roomy = count <= 300; // then every label gets room of its own
  const nodes = cy.nodes().map((n) => ({ id: n.id(), ...n.position(), w: roomy ? Math.max(26, n.data('text').length * 6.2) : 26, h: roomy ? 46 : 26 }));
  let points;
  try { points = await ask({ nodes, edges: cy.edges().map((e) => [e.data('source'), e.data('target')]), keep }); } catch (e) { toast(e.message, 'error'); }
  clearTimeout(arrange.t);
  if (points) settle(points, blank);
  const waited = !$('#busy').hidden;
  $('#canvas').classList.remove('blank');
  busy(null, waited && points ? `${plural(count, 'vertex', 'vertices')} and ${plural(cy.edges().length, 'edge')}, ready` : '');
}

function settle(points, blank) {
  if (state.visible) scattered = true;
  const nodes = cy.nodes().filter((n) => points.has(n.id())); // some may have come or gone in the meantime
  const before = new Map(nodes.map((n) => [n.id(), { ...n.position() }]));
  const positions = (n) => points.get(n.id());
  nodes.positions(positions);
  const view = fitted();
  if (calm || blank || cy.nodes().length > 400) { cy.viewport(view); return; }
  nodes.positions((n) => before.get(n.id()));
  nodes.layout({ name: 'preset', positions, fit: false, animate: true, animationDuration: 350 }).run();
  cy.animate({ ...view, duration: 350 });
}

function labelsLater() {
  clearTimeout(labelsLater.t);
  labelsLater.t = setTimeout(() => relabel(cy, state.prefs.labels), 80);
}

/** Where to put vertices that were there before the view was narrowed. */
function returning() {
  const back = !state.visible && !wide ? home : new Map();
  if (state.visible && wide) {
    home = new Map(cy.nodes().map((n) => [n.id(), { ...n.position() }]));
    scattered = false;
  }
  wide = !state.visible;
  return back;
}

/** Makes the canvas show what it should. Returns whether nearly all of it has a place already. */
function sync(changes = [], { still = false } = {}) {
  const { vertices, edges, unconnected } = shown();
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
  const back = returning();
  const fresh = [];
  const added = [];
  const columns = Math.ceil(Math.sqrt(vertices.length)); // a grid until arranged, so nothing is in one spot
  let moved = false; // whether anything came or went
  if (plain !== edges.length > 3000) { plain = !plain; cy.style(look()); }
  syncing = true;
  cy.batch(() => {
    const gone = cy.elements().filter((el) => !want.has(el.id()));
    moved = gone.nonempty();
    gone.remove();
    for (const [key, data] of want) {
      const el = cy.getElementById(key);
      if (el.empty()) {
        moved = true;
        const spot = placed.get(key) ?? back.get(key);
        const n = fresh.length;
        if (!data.source && !spot) fresh.push(key);
        added.push({ group: data.source ? 'edges' : 'nodes', data: { ...data, font: data.source ? 9 : 11 },
          position: data.source ? undefined : { ...(spot ?? { x: 70 * (n % columns), y: 70 * Math.floor(n / columns) }) } });
      } else {
        el.data(data);
        if (scattered && back.has(key)) el.position({ ...back.get(key) });
      }
    }
    cy.add(added);
    if (!first && fresh.length < 300) place(fresh);
  });
  syncing = false;
  if (first || fresh.length > Math.max(20, cy.nodes().length / 2)) arrange();
  else if (moved && !still && state.prefs.autoArrange) {
    clearTimeout(sync.t);
    sync.t = setTimeout(() => arrange({ keep: true }), 150);
  }
  for (const c of changes) {
    if (c.what !== 'added' && c.what !== 'changed') continue;
    const el = cy.getElementById(c.key);
    el.addClass(c.what);
    setTimeout(() => el.removeClass(c.what), 4000);
  }
  showSelection();
  note(vertices.length, unconnected);
  if (!vertices.length) busy(null);
  return back.size > 0 && fresh.length <= vertices.length / 10;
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
    if (want.size === 1 && !connect.connecting.from) {
      const el = cy.$(':selected');
      if (el.nonempty()) cy.elements().not(el.closedNeighborhood()).not(el.connectedNodes()).addClass('faded');
    }
  });
  syncing = false;
  labelsLater();
  if (reveal && want.size) {
    const eles = cy.$(':selected');
    if (eles.nonempty()) {
      const at = eles.union(eles.connectedNodes()).nodes().map((n) => n.position());
      cy.animate({ ...framing(at, () => Math.max(cy.zoom(), 0.9)), duration: calm ? 0 : 250 });
    }
  }
}

function note(count, unconnected) {
  const el = $('#canvas-note');
  const parts = [];
  if (state.visible) {
    parts.push(`Showing ${count.toLocaleString('en')} of ${plural(state.vertices.size, 'loaded vertex', 'loaded vertices')}. `,
      h('button', { class: 'link', onclick: () => showOnly(null) }, 'Show all'));
  } else if (state.partial) {
    parts.push(`This graph is larger than the limit of ${state.info.limit.toLocaleString('en')}, so only part of it is loaded. Search looks at all of it.`);
  }
  if (unconnected) {
    parts.push(` ${plural(unconnected, 'unconnected vertex', 'unconnected vertices')} hidden. `,
      h('button', { class: 'link', onclick: () => setPref('hideUnconnected', false) }, 'Show'));
  }
  if (state.edgesCut) parts.push(' The graph has too many edges to load them all.');
  el.replaceChildren(...parts);
  el.hidden = parts.length === 0;
  const empty = $('#canvas-empty');
  empty.hidden = !state.loaded || count > 0;
  if (empty.hidden) return;
  if (state.vertices.size) empty.replaceChildren(h('p', {}, 'Everything is hidden.'), h('button', { onclick: () => { state.hidden.clear(); setPref('hideUnconnected', false); showOnly(null); } }, 'Show all'));
  else {
    empty.replaceChildren(h('h2', {}, 'The graph is empty'),
      h('p', {}, state.info.readOnly ? 'Vertices will appear here once something writes them.' : 'Double-click anywhere to add a vertex, or import a file.'));
  }
}

