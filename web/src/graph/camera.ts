// Where the canvas looks.
import type cytoscape from 'cytoscape';
import { calm, cy } from './engine.ts';
import { $ } from '../lib/dom.ts';
import type { Point } from '../model/types.ts';

const CLEAR = 50; // so far from the edge, nothing is behind the buttons on the canvas

const MAX_FIT = 1.5; // a handful of vertices should not fill the screen

// Where vertices are on their way to, while they move there.
let going: Map<string, Point> | null = null;

/** Moves vertices to these places, those on screen gently, along with the view. */
export function fly(points: Map<string, Point>, ms = 350) {
  const seen = cy.extent();
  const nodes = cy.nodes().filter((n) => points.has(n.id())) as cytoscape.NodeCollection;
  const from = new Map((nodes.filter((n) => inside(seen, n.position())) as cytoscape.NodeCollection).map((n) => [n.id(), { ...n.position() }]));
  nodes.positions((n) => points.get(n.id()) ?? n.position());
  const view = fitted();
  const moving = nodes.filter((n) => from.has(n.id())) as cytoscape.NodeCollection;
  moving.positions((n) => from.get(n.id()) ?? n.position());
  // Cytoscape hands positions the node, though its types say the id.
  const positions = (n: cytoscape.NodeSingular) => points.get(n.id()) ?? n.position();
  going = points;
  setTimeout(() => { if (going === points) going = null; }, ms + 100);
  moving.layout({ name: 'preset', positions, fit: false, animate: true, animationDuration: ms } as unknown as cytoscape.LayoutOptions).run();
  cy.animate({ ...view, duration: ms });
}

/** Ends what moves, with every vertex where it was going: what looks at places next should not see them halfway. */
export function land() {
  cy.stop(true);
  if (!going) return;
  const points = going;
  going = null;
  cy.nodes().stop(true);
  cy.nodes().positions((n) => points.get(n.id()) ?? n.position());
}

export const inside = (box: { x1: number; x2: number; y1: number; y2: number }, p: Point) => p.x > box.x1 && p.x < box.x2 && p.y > box.y1 && p.y < box.y2;

let size: { w: number; h: number } | null = null; // of the canvas, when it was last on screen
const room = () => size ?? { w: cy.width(), h: cy.height() };

export function fit() {
  land();
  if (cy.nodes().nonempty()) cy.animate({ ...fitted(), duration: calm ? 0 : 200 });
}

/** The view that has these positions in the middle, and all of them on screen. */
export function framing(at: Point[], zoomFor: (width: number, height: number) => number) {
  // Cytoscape's own boxes count labels too, and those can be many times the size of a vertex.
  const [xs, ys] = [at.map((p) => p.x), at.map((p) => p.y)];
  const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const zoom = zoomFor(x2 - x1 + 26, y2 - y1 + 26);
  const { w, h } = room();
  return { zoom, pan: { x: w / 2 - (zoom * (x1 + x2)) / 2, y: h / 2 - (zoom * (y1 + y2)) / 2 } };
}

const MARGIN = 55; // around a fitted graph, enough for the captions and the buttons on the canvas

/** The same at the top, and more when there is a note below the buttons. */
const topMargin = () => Math.min(room().h / 3, Math.max(MARGIN, $('#canvas-top').offsetHeight + 25));

/** The view that shows the whole graph. */
export function fitted() {
  const top = topMargin();
  const { zoom, pan } = framing(cy.nodes().map((n) => n.position()), (width, height) => Math.max(0.05, Math.min(MAX_FIT, (room().w - 2 * MARGIN) / width, (room().h - top - MARGIN) / height)));
  return { zoom, pan: { x: pan.x, y: pan.y + (top - MARGIN) / 2 } };
}

/** Moves to these elements, and closer if they are too small to read. */
export function lookAt(eles: cytoscape.CollectionReturnValue) {
  if (eles.empty()) return;
  land();
  const at = eles.union(eles.connectedNodes()).nodes().map((n) => n.position());
  cy.animate({ ...framing(at, () => Math.max(cy.zoom(), 0.9)), duration: calm ? 0 : 250 });
}

/** Takes in that the canvas has another size. What was all in view stays so, and else the middle stays the middle. */
export function follow() {
  const before = size;
  const all = cy.nodes().map((n) => n.renderedPosition());
  cy.resize();
  size = { w: cy.width(), h: cy.height() };
  if (!before || !all.length || (before.w === size.w && before.h === size.h)) return;
  const holds = ({ w, h }: { w: number; h: number }, edge = 0) => all.every((p) => p.x >= edge && p.y >= edge && p.x <= w - edge && p.y <= h - edge);
  const by = { x: (size.w - before.w) / 2, y: (size.h - before.h) / 2 };
  const [whole, clear] = [holds(before), holds(before, CLEAR)];
  cy.panBy(by);
  for (const p of all) { p.x += by.x; p.y += by.y; }
  if ((whole && !holds(size)) || (clear && !holds(size, CLEAR))) cy.viewport(fitted());
}
