// Drawing an edge from one vertex to another: by dragging the small circle next
// to the selected vertex, or by pressing c and then clicking the target.
import type cytoscape from 'cytoscape';
import { emit, isVertex, state } from '../model/state.ts';
import { $ } from '../lib/dom.ts';
import { cy, keyOf } from './engine.ts';
import { clearFaded } from './selection.ts';
import type { Point, VKey } from '../model/types.ts';

export const connecting = {
  from: null as VKey | null, // the vertex the new edge starts at
  done: null as ((to: VKey) => void) | null,
  endedAt: 0,
};
// A finger needs a larger circle, and that must not cover the vertex.
const REACH = matchMedia('(pointer: coarse)').matches ? 24 : 13;
let drag: (Point & { from: VKey; slack: number }) | null = null; // while the circle is held down
let pointer: Point | null = null; // where the line ends, relative to the canvas
let target: VKey | null = null;

const selectedVertex = () => { const [only] = state.selection; return state.selection.length === 1 && only && isVertex(only) ? only : null; };

export function startHandle() {
  const handle = $('#handle');
  cy.on('render', draw);
  cy.on('tap', 'node', (ev) => {
    if (!connecting.from) return;
    // Wait until Cytoscape is done with this click, or it would go on to select
    // the target, and that would close the form for the new edge.
    const { done } = connecting;
    const key = keyOf<VKey>(ev.target as cytoscape.NodeSingular);
    setTimeout(() => done?.(key), 0);
  });
  // Pressing the circle shows nothing yet: it may become a drag or a click.
  handle.addEventListener('pointerdown', (ev) => {
    const from = selectedVertex();
    if (ev.button || !from) return;
    ev.preventDefault();
    handle.setPointerCapture(ev.pointerId);
    drag = { from, x: ev.clientX, y: ev.clientY, slack: ev.pointerType === 'touch' ? 12 : 5 };
  });
  $('#view-graph').addEventListener('pointermove', (ev) => {
    if (drag && !connecting.from && Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) > drag.slack) emit('connect', drag.from);
    if (!connecting.from) return;
    const box = $('#canvas').getBoundingClientRect();
    pointer = { x: ev.clientX - box.left, y: ev.clientY - box.top };
    aim(nodeAt(pointer));
    draw();
  });
  handle.addEventListener('pointerup', () => {
    if (!drag) return;
    const { from } = drag;
    drag = null;
    // A click on the circle does what c does: the next click is the target.
    if (!connecting.from) emit('connect', from);
    else if (target && target !== connecting.from) connecting.done?.(target);
    else emit('connect-cancel');
  });
  handle.addEventListener('pointercancel', () => { drag = null; if (connecting.from) emit('connect-cancel'); });
}

function nodeAt(p: Point) {
  let best: VKey | null = null;
  let least = Infinity;
  cy.nodes().forEach((n) => {
    const at = n.renderedPosition();
    const d = Math.hypot(at.x - p.x, at.y - p.y);
    if (d < least && d < n.renderedOuterWidth() / 2 + 12) { best = keyOf<VKey>(n); least = d; }
  });
  return best;
}

function aim(key: VKey | null) {
  if (key === target) return;
  if (target) cy.getElementById(target).removeClass('target');
  target = key;
  if (key && key !== connecting.from) cy.getElementById(key).addClass('target');
}

/** Puts the circle next to the selected vertex, and the line where the pointer is. */
function draw() {
  const node = cy.getElementById(connecting.from ?? selectedVertex() ?? '');
  const handle = $('#handle');
  handle.hidden = node.empty() || state.info.readOnly || Boolean(connecting.from && !drag);
  $('#connect-note').hidden = !connecting.from;
  const line = $<SVGSVGElement>('#connect-line');
  line.toggleAttribute('hidden', !connecting.from || !pointer || node.empty());
  if (node.empty()) return;
  const at = node.renderedPosition();
  const held = drag && pointer ? pointer : { x: at.x + node.renderedOuterWidth() / 2 + REACH, y: at.y };
  handle.style.transform = `translate(${held.x}px, ${held.y}px) translate(-50%, -50%)`;
  const l = line.firstElementChild;
  if (connecting.from && pointer && l) {
    l.setAttribute('x1', String(at.x)); l.setAttribute('y1', String(at.y));
    l.setAttribute('x2', String(pointer.x)); l.setAttribute('y2', String(pointer.y));
  }
}

export function startConnect(from: VKey, done: (to: VKey) => void) {
  connecting.from = from;
  connecting.done = (key) => { stopConnect(); done(key); };
  pointer = null;
  clearFaded(); // any of them may be the target
  cy.getElementById(from).addClass('source');
  cy.autounselectify(true);
  cy.autoungrabify(true);
  draw();
}

export function stopConnect() {
  if (!connecting.from) return;
  cy.getElementById(connecting.from).removeClass('source');
  aim(null);
  Object.assign(connecting, { from: null, done: null, endedAt: Date.now() });
  drag = null;
  pointer = null;
  cy.autounselectify(false);
  cy.autoungrabify(false);
  emit('connected');
  draw();
}
