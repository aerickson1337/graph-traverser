// Gives everything a place, with the layout running in a worker.
import type cytoscape from 'cytoscape';
import { state } from '../model/state.ts';
import { $, messageOf, plural, toast } from '../lib/dom.ts';
import { busy } from './busy.ts';
import { fitted } from './camera.ts';
import { calm, cy, visibleOnScreen } from './engine.ts';
import { places } from './place.ts';
import type { LayoutAnswer, LayoutRequest } from './layout.ts';
import type { Point } from '../model/types.ts';

let worker: Worker | null = null;
let running = false; // a layout is being worked out
let pending = false; // one is wanted once the canvas is on screen
let spinning: ReturnType<typeof setTimeout> | undefined;

export const arranging = () => running;
export const arrangeWanted = () => pending;

function ask(message: LayoutRequest): Promise<Map<string, Point>> {
  // Only one layout counts, the last. Stopping the worker is the one way to stop the others.
  if (running && worker) { worker.terminate(); worker = null; }
  worker ??= new Worker(new URL('./layout.worker.ts', import.meta.url), { type: 'module' });
  running = true;
  const w = worker;
  return new Promise((resolve, reject) => {
    w.onmessage = (ev: MessageEvent<LayoutAnswer>) => { running = false; resolve(ev.data.points); };
    w.onerror = (ev) => { running = false; worker = null; reject(new Error(`The layout failed: ${ev.message}`)); };
    w.postMessage(message);
  });
}

/** Lays the graph out. keep starts from where things are, so they move less. */
export async function arrange({ keep = false } = {}) {
  if (!visibleOnScreen()) { pending = true; return; }
  pending = false;
  clearTimeout(spinning);
  if (cy.nodes().empty()) { busy(null); return; }
  cy.resize();
  const count = cy.nodes().length;
  const blank = $('#canvas').classList.contains('blank');
  const saying = `Arranging ${plural(count, 'vertex', 'vertices')}…`;
  // Small graphs are done before a spinner would be of any use.
  if (!$('#busy').hidden || cy.elements().length > 1500) busy(saying);
  else spinning = setTimeout(() => busy(saying), 250);
  const roomy = count <= 300; // then every label gets room of its own
  const nodes = cy.nodes().map((n) => ({ id: n.id(), ...n.position(), w: roomy ? Math.max(26, String(n.data('text')).length * 6.2) : 26, h: roomy ? 46 : 26 }));
  let points: Map<string, Point> | undefined;
  try {
    points = await ask({ nodes, edges: cy.edges().map((e) => [e.data('source') as string, e.data('target') as string]), keep });
  } catch (e) { toast(messageOf(e), 'error'); }
  clearTimeout(spinning);
  if (points) settle(points, blank);
  const waited = !$('#busy').hidden;
  $('#canvas').classList.remove('blank');
  busy(null, waited && points ? `${plural(count, 'vertex', 'vertices')} and ${plural(cy.edges().length, 'edge')}, ready` : '');
}

function settle(points: Map<string, Point>, blank: boolean) {
  if (state.visible) places.scattered = true;
  const nodes = cy.nodes().filter((n) => points.has(n.id())) as cytoscape.NodeCollection; // some may have come or gone in the meantime
  const before = new Map(nodes.map((n) => [n.id(), { ...n.position() }]));
  const positions = (n: cytoscape.NodeSingular) => points.get(n.id()) ?? n.position();
  nodes.positions(positions);
  const view = fitted();
  if (calm || blank || cy.nodes().length > 400) { cy.viewport(view); return; }
  nodes.positions((n) => before.get(n.id()) ?? n.position());
  // Cytoscape hands positions the node, though its types say the id.
  nodes.layout({ name: 'preset', positions, fit: false, animate: true, animationDuration: 350 } as unknown as cytoscape.LayoutOptions).run();
  cy.animate({ ...view, duration: 350 });
}
