// Draws the graph, and turns clicks on it into actions.
import { state, on, emit } from '../model/state.js';
import { neighbors, select, shown } from '../model/scope.js';
import { caption, styleOf } from '../model/look.js';
import { $ } from '../lib/dom.js';
import { cy, create, restyle, suit, visibleOnScreen } from './engine.js';
import { arrange } from './arrange.js';
import { busy, large, painted } from './busy.js';
import { fit, follow, lookAt } from './camera.js';
import { connecting, startHandle } from './connect.js';
import { relabel } from './labels.js';
import { note } from './note.js';
import { place, places, returning } from './place.js';
import { focus, widen } from './reach.js';

let syncing = false; // while we select and add things ourselves, which is not news

export function start() {
  create($('#canvas'));
  startHandle();
  watchClicks();
  cy.on('viewport', labelsLater);
  new ResizeObserver(() => { if (visibleOnScreen()) { follow(); if (arrange.pending) arrange(); } }).observe($('#canvas'));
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
    if (what === 'captions') sync();
    if (what === 'theme') { restyle(); sync(); }
  });
}

function watchClicks() {
  let timer;
  cy.on('select unselect', () => {
    if (syncing) return;
    clearTimeout(timer);
    timer = setTimeout(() => select(cy.$(':selected').map((el) => el.id())), 0);
  });
  // The second half of a double click on an edge's target is not a double click.
  const drawing = () => connecting.from || Date.now() - connecting.endedAt < 400;
  // The browser's own double click keeps time even when a large graph is slow to
  // respond to the first one. Touch has only dbltap. Where both come, both
  // come after the same second tap, and one counts.
  let tapped = null;
  let used = false;
  const twice = () => {
    if (!tapped || used || drawing()) return;
    used = true;
    if (tapped.target === cy) {
      if (!state.info.readOnly) emit('new-vertex', { at: tapped.position });
    } else if (tapped.target.isNode()) (state.visible ? widen : focus)(tapped.target.id());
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
}

async function redraw({ refit, slow } = {}) {
  const back = refit && !state.visible;
  if (large() && (refit || slow)) {
    busy(back ? 'Bringing back the whole graph…' : 'Updating…');
    await painted();
  }
  const known = sync();
  if (back && known) { busy(null); cy.resize(); fit(); } else if (refit) arrange();
  else if (!arrange.running) busy(null);
}

function labelsLater() {
  clearTimeout(labelsLater.t);
  labelsLater.t = setTimeout(() => relabel(cy, state.prefs.labels), 80);
}

/** What should be on the canvas, as Cytoscape data by key. */
function wanted({ vertices, edges }) {
  const want = new Map();
  for (const v of vertices) {
    const more = state.visible ? [...neighbors(v.key)].filter((k) => !state.visible.has(k)).length : 0;
    want.set(v.key, { id: v.key, text: caption(v) + (more ? `  +${more}` : ''), ...styleOf(v.label) });
  }
  for (const e of edges) want.set(e.key, { id: e.key, source: e.from, target: e.to, text: e.label });
  return want;
}

/** Adds, updates and removes. at has the places that are known. Returns the keys without one. */
function apply(want, at, returned) {
  const fresh = [];
  const added = [];
  const columns = Math.ceil(Math.sqrt(want.size)); // a grid until arranged, so nothing is in one spot
  // An edge cannot be given other ends, so one whose id was used again is replaced.
  const stays = (el) => { const d = want.get(el.id()); return d && d.source === el.data('source') && d.target === el.data('target'); };
  const gone = cy.elements().filter((el) => !stays(el));
  gone.remove();
  for (const [key, data] of want) {
    const el = cy.getElementById(key);
    if (el.nonempty()) {
      el.data(data);
      if (places.scattered && returned.has(key)) el.position({ ...returned.get(key) });
    } else if (data.source) added.push({ group: 'edges', data: { ...data, font: 9 } });
    else {
      const n = fresh.length;
      if (!at.has(key)) fresh.push(key);
      added.push({ group: 'nodes', data: { ...data, font: 11 }, position: { ...(at.get(key) ?? { x: 70 * (n % columns), y: 70 * Math.floor(n / columns) }) } });
    }
  }
  cy.add(added);
  return { fresh, moved: added.length > 0 || gone.nonempty() };
}

/** Makes the canvas show what it should. Returns whether nearly all of it has a place already. */
function sync(changes = [], { still = false } = {}) {
  const now = shown();
  const first = cy.nodes().empty();
  const returned = returning();
  const at = new Map([...returned, ...changes.filter((c) => c.what === 'placed').map((c) => [c.key, c.at])]);
  suit(now.edges.length);
  let result;
  syncing = true;
  cy.batch(() => {
    result = apply(wanted(now), at, returned);
    if (!first && result.fresh.length < 300) place(result.fresh);
  });
  syncing = false;
  const { fresh, moved } = result;
  if (first || fresh.length > Math.max(20, cy.nodes().length / 2)) arrange();
  else if (moved && !still && state.prefs.autoArrange) {
    clearTimeout(sync.t);
    sync.t = setTimeout(() => arrange({ keep: true }), 150);
  }
  flash(changes);
  showSelection();
  note(now.vertices.length, now.unconnected);
  if (!now.vertices.length) busy(null);
  return returned.size > 0 && fresh.length <= now.vertices.length / 10;
}

function flash(changes) {
  for (const c of changes) {
    if (c.what !== 'added' && c.what !== 'changed') continue;
    const el = cy.getElementById(c.key);
    el.addClass(c.what);
    setTimeout(() => el.removeClass(c.what), 4000);
  }
}

function showSelection(reveal) {
  const want = new Set(state.selection);
  syncing = true;
  cy.batch(() => {
    cy.elements().forEach((el) => {
      if (want.has(el.id()) !== el.selected()) el[want.has(el.id()) ? 'select' : 'unselect']();
    });
    cy.elements().removeClass('faded near');
    if (want.size === 1 && !connecting.from) {
      const el = cy.$(':selected');
      if (el.nonempty()) cy.elements().not(el.closedNeighborhood()).not(el.connectedNodes()).addClass('faded');
      el.connectedEdges().addClass('near');
    }
  });
  syncing = false;
  labelsLater();
  if (reveal && want.size) lookAt(cy.$(':selected'));
}
