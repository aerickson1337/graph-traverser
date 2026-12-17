// Places for single vertices, without moving the others.
import { state } from '../model/state.js';
import { cy } from './engine.js';

export const places = {
  wide: true, // whether the canvas last had everything on it
  home: new Map(), // where everything was before the view was narrowed
  scattered: false, // whether a narrowed view was arranged, so places are no longer those
};

/** Where to put vertices that were there before the view was narrowed. */
export function returning() {
  const back = !state.visible && !places.wide ? places.home : new Map();
  if (state.visible && places.wide) {
    places.home = new Map(cy.nodes().map((n) => [n.id(), { ...n.position() }]));
    places.scattered = false;
  }
  places.wide = !state.visible;
  return back;
}

// Puts new vertices in the nearest free spot to a neighbor, or to the middle of
// the screen, so the rest of the picture stays put.
export function place(keys) {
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
