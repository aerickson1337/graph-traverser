// Gives everything a place, with the layout running in a worker.
import { state } from '../model/state.js';
import { $, plural, toast } from '../lib/dom.js';
import { busy } from './busy.js';
import { fitted } from './camera.js';
import { calm, cy, visibleOnScreen } from './engine.js';
import { places } from './place.js';

let worker = null;

function ask(message) {
  // Only one layout counts, the last. Stopping the worker is the one way to stop the others.
  if (arrange.running) { worker.terminate(); worker = null; }
  worker ??= new Worker('js/graph/layout.worker.js');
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
  if (!visibleOnScreen()) { arrange.pending = true; return; }
  arrange.pending = false;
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
  if (state.visible) places.scattered = true;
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
