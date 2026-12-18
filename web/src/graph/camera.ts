// Where the canvas looks.
import type cytoscape from 'cytoscape';
import { calm, cy } from './engine.ts';
import type { Point } from '../model/types.ts';

const MAX_FIT = 1.5; // a handful of vertices should not fill the screen

export function fit() {
  if (cy.nodes().nonempty()) cy.animate({ ...fitted(), duration: calm ? 0 : 200 });
}

/** The view that has these positions in the middle, and all of them on screen. */
export function framing(at: Point[], zoomFor: (width: number, height: number) => number) {
  // Cytoscape's own boxes count labels too, and those can be many times the size of a vertex.
  const [xs, ys] = [at.map((p) => p.x), at.map((p) => p.y)];
  const [x1, x2, y1, y2] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const zoom = zoomFor(x2 - x1 + 26, y2 - y1 + 26);
  return { zoom, pan: { x: cy.width() / 2 - (zoom * (x1 + x2)) / 2, y: cy.height() / 2 - (zoom * (y1 + y2)) / 2 } };
}

export const fitted = () => framing(cy.nodes().map((n) => n.position()), (width, height) => Math.max(0.05, Math.min(MAX_FIT, (cy.width() - 110) / width, (cy.height() - 110) / height)));

/** Moves to these elements, and closer if they are too small to read. */
export function lookAt(eles: cytoscape.CollectionReturnValue) {
  if (eles.empty()) return;
  const at = eles.union(eles.connectedNodes()).nodes().map((n) => n.position());
  cy.animate({ ...framing(at, () => Math.max(cy.zoom(), 0.9)), duration: calm ? 0 : 250 });
}

let size: { w: number; h: number } | null = null;

/** Takes in that the canvas has another size. What was all in view stays so, and else the middle stays the middle. */
export function follow() {
  const before = size;
  const all = cy.nodes().map((n) => n.renderedPosition());
  cy.resize();
  size = { w: cy.width(), h: cy.height() };
  if (!before || !all.length || (before.w === size.w && before.h === size.h)) return;
  const inside = ({ w, h }: { w: number; h: number }) => all.every((p) => p.x >= 0 && p.y >= 0 && p.x <= w && p.y <= h);
  const by = { x: (size.w - before.w) / 2, y: (size.h - before.h) / 2 };
  const whole = inside(before);
  cy.panBy(by);
  for (const p of all) { p.x += by.x; p.y += by.y; }
  if (whole && !inside(size)) cy.viewport(fitted());
}
