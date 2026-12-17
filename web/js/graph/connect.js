// Drawing an edge from one vertex to another: by dragging the small circle next
// to the selected vertex, or by pressing c and then clicking the target.
import { emit, isVertex, state } from '../model/state.js';
import { $ } from '../lib/dom.js';
import { cy } from './engine.js';

export const connecting = { from: null, done: null, endedAt: 0 };
// A finger needs a larger circle, and that must not cover the vertex.
const REACH = matchMedia('(pointer: coarse)').matches ? 24 : 13;
let drag = null; // {from, x, y, slack} while the circle is held down
let pointer = null; // where the line ends, relative to the canvas
let target = null;

export function startHandle() {
  const handle = $('#handle');
  cy.on('render', draw);
  cy.on('tap', 'node', (ev) => {
    if (!connecting.from) return;
    // Wait until Cytoscape is done with this click, or it would go on to select
    // the target, and that would close the form for the new edge.
    const { done } = connecting;
    const key = ev.target.id();
    setTimeout(() => done?.(key), 0);
  });
  // Pressing the circle shows nothing yet: it may become a drag or a click.
  handle.addEventListener('pointerdown', (ev) => {
    if (ev.button) return;
    ev.preventDefault();
    handle.setPointerCapture(ev.pointerId);
    drag = { from: state.selection[0], x: ev.clientX, y: ev.clientY, slack: ev.pointerType === 'touch' ? 12 : 5 };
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
    else if (target && target !== connecting.from) connecting.done(target);
    else emit('connect-cancel');
  });
  handle.addEventListener('pointercancel', () => { drag = null; if (connecting.from) emit('connect-cancel'); });
}

function nodeAt(p) {
  let best = null;
  let least = Infinity;
  cy.nodes().forEach((n) => {
    const at = n.renderedPosition();
    const d = Math.hypot(at.x - p.x, at.y - p.y);
    if (d < least && d < n.renderedOuterWidth() / 2 + 12) { best = n.id(); least = d; }
  });
  return best;
}

function aim(key) {
  if (key === target) return;
  if (target) cy.getElementById(target).removeClass('target');
  target = key;
  if (key && key !== connecting.from) cy.getElementById(key).addClass('target');
}

/** Puts the circle next to the selected vertex, and the line where the pointer is. */
function draw() {
  const only = state.selection.length === 1 && isVertex(state.selection[0]) ? state.selection[0] : null;
  const node = cy.getElementById(connecting.from ?? only ?? '');
  const handle = $('#handle');
  handle.hidden = node.empty() || state.info.readOnly || Boolean(connecting.from && !drag);
  $('#connect-note').hidden = !connecting.from;
  const line = $('#connect-line');
  line.toggleAttribute('hidden', !connecting.from || !pointer || node.empty());
  if (node.empty()) return;
  const at = node.renderedPosition();
  const held = drag && pointer ? pointer : { x: at.x + node.renderedOuterWidth() / 2 + REACH, y: at.y };
  handle.style.transform = `translate(${held.x}px, ${held.y}px) translate(-50%, -50%)`;
  if (connecting.from && pointer) {
    const l = line.firstElementChild;
    l.setAttribute('x1', at.x); l.setAttribute('y1', at.y);
    l.setAttribute('x2', pointer.x); l.setAttribute('y2', pointer.y);
  }
}

export function startConnect(from, done) {
  connecting.from = from;
  connecting.done = (key) => { stopConnect(); done(key); };
  pointer = null;
  cy.elements().removeClass('faded'); // any of them may be the target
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
