// Drawing an edge from one vertex to another: by dragging the small circle next
// to the selected vertex, or by pressing c and then clicking the target.
import { state, emit, isVertex } from './store.js';
import { $ } from './ui.js';

export const connecting = { from: null, done: null, endedAt: 0 };
let cy;
let drag = null; // {x, y, moved} while the circle is held down
let pointer = null; // where the line ends, relative to the canvas
let target = null;

export function start(instance) {
  cy = instance;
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
  $('#view-graph').addEventListener('pointermove', (ev) => {
    if (!connecting.from) return;
    const box = $('#canvas').getBoundingClientRect();
    pointer = { x: ev.clientX - box.left, y: ev.clientY - box.top };
    if (drag && Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y) > 6) drag.moved = true;
    aim(nodeAt(pointer));
    draw();
  });
  handle.addEventListener('pointerdown', (ev) => {
    if (ev.button) return;
    ev.preventDefault();
    const from = state.selection[0];
    if (connecting.from) stopConnect();
    handle.setPointerCapture(ev.pointerId);
    drag = { x: ev.clientX, y: ev.clientY, moved: false };
    emit('connect', from);
  });
  handle.addEventListener('pointerup', () => {
    if (!drag) return;
    const { moved } = drag;
    drag = null;
    // A plain click on the circle does what c does: the next click is the target.
    if (!moved) { draw(); return; }
    if (target && target !== connecting.from) connecting.done?.(target);
    else emit('connect-cancel');
  });
  handle.addEventListener('pointercancel', () => { if (drag) { drag = null; emit('connect-cancel'); } });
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
  $('#connect-note').textContent = `${drag?.moved ? 'Drop it on' : 'Click'} the vertex the edge should point to. ${drag?.moved ? 'Drop it elsewhere to cancel.' : 'Esc cancels.'}`;
  const line = $('#connect-line');
  line.toggleAttribute('hidden', !connecting.from || !pointer || node.empty());
  if (node.empty()) return;
  const at = node.renderedPosition();
  const edge = { x: at.x + node.renderedOuterWidth() / 2 + 13, y: at.y };
  const held = drag?.moved && pointer ? pointer : edge;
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
