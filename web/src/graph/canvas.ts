// Draws the graph, and turns clicks on it into actions.
import type cytoscape from 'cytoscape';
import { emit, on, state, type Placed } from '../model/state.ts';
import { missingNeighbors, select, shown } from '../model/scope.ts';
import { caption, styleOf } from '../model/look.ts';
import { $ } from '../lib/dom.ts';
import { cy, create, keyOf, restyle, suit, visibleOnScreen } from './engine.ts';
import { arrange, arrangeWanted, arranging } from './arrange.ts';
import { busy, large, painted } from './busy.ts';
import { fit, follow, lookAt } from './camera.ts';
import { connecting, startHandle } from './connect.ts';
import { relabel, resetLabels } from './labels.ts';
import { diffData, type Data } from './data.ts';
import { applySelection } from './selection.ts';
import { note } from './note.ts';
import { place, places, returning } from './place.ts';
import { goInto } from './reach.ts';
import type { Change, Edge, Point, VKey, Vertex } from '../model/types.ts';

let syncing = false; // while we select and add things ourselves, which is not news
let labelling: ReturnType<typeof setTimeout> | undefined;
let rearranging: ReturnType<typeof setTimeout> | undefined;

export function start() {
  create($('#canvas'));
  resetLabels();
  startHandle();
  watchClicks();
  cy.on('viewport', labelsLater);
  new ResizeObserver(() => { if (visibleOnScreen()) { follow(); if (arrangeWanted()) void arrange(); } }).observe($('#canvas'));
  $('#fit').onclick = fit;
  $('#relayout').onclick = () => arrange();
  on('data', (changes) => sync(changes));
  on('visible', (how) => void redraw(how));
  on('busy', (text) => busy(text));
  on('status', () => { if (state.error && !state.loaded) busy(null); }); // the banner says why
  on('selection', (how) => {
    if (state.prefs.hideUnconnected) sync([], { still: true }); // the selected vertex is always shown
    showSelection(how?.reveal);
  });
  on('connected', () => showSelection());
  on('captions', () => sync([], { labels: true }));
  on('theme', () => { restyle(); sync([], { labels: true }); });
}

function watchClicks() {
  let timer: ReturnType<typeof setTimeout> | undefined;
  cy.on('select unselect', () => {
    if (syncing) return;
    clearTimeout(timer);
    timer = setTimeout(() => select(cy.$(':selected').map((el) => keyOf(el))), 0);
  });
  // The second half of a double click on an edge's target is not a double click.
  const drawing = () => connecting.from || Date.now() - connecting.endedAt < 400;
  // The browser's own double click keeps time even when a large graph is slow to
  // respond to the first one. Touch has only dbltap. Where both come, both
  // come after the same second tap, and one counts.
  let tapped: cytoscape.EventObject | null = null;
  let used = false;
  const twice = () => {
    if (!tapped || used || drawing()) return;
    used = true;
    const { target } = tapped as { target: cytoscape.Core | cytoscape.SingularElementReturnValue };
    if (target === cy) {
      if (!state.info.readOnly) emit('new-vertex', { at: tapped.position });
    } else if ('isNode' in target && target.isNode()) void goInto(keyOf<VKey>(target));
  };
  cy.on('tap', (ev) => { tapped = ev; used = false; });
  cy.on('dbltap', twice);
  $('#canvas').addEventListener('dblclick', twice);
  cy.on('mouseover', 'node, edge', (ev) => {
    const el = ev.target as cytoscape.SingularElementReturnValue;
    $('#canvas').style.cursor = 'pointer';
    if (!el.hasClass('named')) el.data({ grow: 0, font: 11 * Math.max(1, 1 / cy.zoom()) });
    el.addClass('hover');
  });
  cy.on('mouseout', 'node, edge', (ev) => { $('#canvas').style.cursor = ''; (ev.target as cytoscape.SingularElementReturnValue).removeClass('hover'); });
}

async function redraw({ refit = false, slow = false } = {}) {
  const back = refit && !state.visible;
  if (large() && (refit || slow)) {
    busy(back ? 'Bringing back the whole graph…' : 'Updating…');
    await painted();
  }
  const known = sync([], { labels: true });
  if (back && known) { busy(null); cy.resize(); fit(); } else if (refit) void arrange();
  else if (!arranging()) busy(null);
}

function labelsLater() {
  clearTimeout(labelling);
  labelling = setTimeout(() => relabel(cy, state.prefs.labels), 80);
}

function relabelNow() {
  clearTimeout(labelling);
  relabel(cy, state.prefs.labels);
}

/** What should be on the canvas, as Cytoscape data by key. */
function wanted({ vertices, edges }: { vertices: Vertex[]; edges: Edge[] }) {
  const want = new Map<string, Data>();
  const visible = state.visible;
  const missing = visible ? missingNeighbors(vertices.map((v) => v.key), state.edges.values(), visible) : null;
  for (const v of vertices) {
    const more = missing?.get(v.key) ?? 0;
    want.set(v.key, { id: v.key, text: caption(v) + (more ? `  +${more}` : ''), ...styleOf(v.label) });
  }
  for (const e of edges) want.set(e.key, { id: e.key, source: e.from, target: e.to, text: e.label });
  return want;
}

const applied = new Map<string, Data>();

/** Adds, updates and removes. at has the places that are known. Returns the keys without one. */
function apply(want: Map<string, Data>, at: Map<string, Point>, returned: Map<string, Point>) {
  const fresh: VKey[] = [];
  const added: cytoscape.ElementDefinition[] = [];
  const columns = Math.ceil(Math.sqrt(want.size)); // a grid until arranged, so nothing is in one spot
  // An edge cannot be given other ends, so one whose id was used again is replaced.
  const stays = (el: cytoscape.SingularElementArgument) => { const d = want.get(el.id()); return d && d.source === el.data('source') && d.target === el.data('target'); };
  const gone = cy.elements().filter((el) => !stays(el));
  gone.remove();
  gone.forEach((el) => { applied.delete(el.id()); });
  let changed = gone.nonempty();
  for (const [key, data] of want) {
    const el = cy.getElementById(key);
    const back = returned.get(key);
    if (el.nonempty()) {
      const patch = diffData(applied.get(key), data);
      if (patch) { el.data(patch); changed = true; }
      if (places.scattered && back) el.position({ ...back });
    } else if (data.source) { added.push({ group: 'edges', data: { ...data, font: 9 } }); changed = true; }
    else {
      const n = fresh.length;
      if (!at.has(key)) fresh.push(key as VKey);
      added.push({ group: 'nodes', data: { ...data, font: 11 }, position: { ...(at.get(key) ?? { x: 70 * (n % columns), y: 70 * Math.floor(n / columns) }) } });
      changed = true;
    }
    applied.set(key, data);
  }
  cy.add(added);
  return { fresh, moved: added.length > 0 || gone.nonempty(), changed };
}

/** Makes the canvas show what it should. Returns whether nearly all of it has a place already. */
function sync(changes: (Change | Placed)[] = [], { still = false, labels = false } = {}) {
  const now = shown();
  const first = cy.nodes().empty();
  const returned = returning();
  const at = new Map<string, Point>([...returned, ...changes.flatMap((c) => (c.what === 'placed' ? [[c.key, c.at] as const] : []))]);
  suit(now.edges.length);
  let result = { fresh: [] as VKey[], moved: false, changed: false };
  syncing = true;
  cy.batch(() => {
    result = apply(wanted(now), at, returned);
    if (!first && result.fresh.length < 300) place(result.fresh);
  });
  syncing = false;
  const { fresh, moved } = result;
  if (first || fresh.length > Math.max(20, cy.nodes().length / 2)) void arrange();
  else if (moved && !still && state.prefs.autoArrange) {
    clearTimeout(rearranging);
    rearranging = setTimeout(() => void arrange({ keep: true }), 150);
  }
  flash(changes);
  const selectionChanged = showSelection(false, { force: moved });
  if ((labels || first || result.changed || changes.length > 0) && !selectionChanged) labelsLater();
  note(now.vertices.length, now.unconnected);
  if (!now.vertices.length) busy(null);
  return returned.size > 0 && fresh.length <= now.vertices.length / 10;
}

function flash(changes: (Change | Placed)[]) {
  for (const c of changes) {
    if (c.what !== 'added' && c.what !== 'changed') continue;
    const el = cy.getElementById(c.key);
    el.addClass(c.what);
    setTimeout(() => el.removeClass(c.what), 4000);
  }
}

function showSelection(reveal = false, { force = false } = {}) {
  syncing = true;
  const result = applySelection(state.selection, { connecting: Boolean(connecting.from), force });
  syncing = false;
  if (result.changed) relabelNow();
  if (reveal && result.selected.nonempty()) lookAt(result.selected);
  return result.changed;
}
