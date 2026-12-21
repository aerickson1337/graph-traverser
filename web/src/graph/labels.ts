// Decides which labels to write. A large graph has room for only a few, so the
// best connected vertices go first, and no label is written over another.
import type cytoscape from 'cytoscape';
import type { Point } from '../model/types.ts';

const MOST_EDGES = 150;
// Fewer as there is more to cover: 75 for a hundred vertices, 35 for five hundred, 30 for a thousand.
const most = (vertices: number) => Math.round(25 + 5000 / vertices);

/** A label on screen, in pixels. */
export interface Spot extends Point {
  id: string;
  w: number;
}

/** Takes labels most important first, and returns the ids of those that fit. */
export function fitting(items: Spot[], limit = most(items.length), height = 20) {
  const taken: Spot[] = [];
  for (const a of items) {
    if (taken.length >= limit) break;
    if (taken.every((b) => Math.abs(a.x - b.x) > (a.w + b.w) / 2 || Math.abs(a.y - b.y) > height)) taken.push(a);
  }
  return new Set(taken.map((t) => t.id));
}

// What the last relabel named, so the next one only touches what changes.
let lastNamed = new Set<string>();

/** Forget labels applied to a previous graph instance. */
export function resetLabels() {
  lastNamed = new Set();
}

/** Sets the class "named" on what gets a label, for where the screen is now. */
export function relabel(cy: cytoscape.Core, mode: 'auto' | 'all' | 'none') {
  const zoom = cy.zoom();
  const chosen = cy.$(':selected');
  const own = chosen.length === 1 ? chosen.closedNeighborhood() : chosen;
  const named = new Set(own.length <= 80 ? own.map((el) => el.id()) : chosen.map((el) => el.id()));
  // Auto keeps labels readable however far out the view is. All leaves them their size.
  const grow = mode === 'all' ? 1 : Math.max(1, 1 / zoom);
  if (mode === 'all') cy.elements().forEach((el) => { named.add(el.id()); });
  else if (mode !== 'none') {
    const box = cy.extent();
    const inside = (p: Point) => p.x > box.x1 && p.x < box.x2 && p.y > box.y1 && p.y < box.y2;
    const nodes = cy.nodes().filter((n) => inside(n.position())) as cytoscape.NodeCollection;
    if (nodes.length <= 60 && zoom >= 0.8) nodes.forEach((n) => { named.add(n.id()); });
    else {
      const ranked = nodes.map((n) => ({ id: n.id(), rank: (n.selected() ? 2e6 : named.has(n.id()) ? 1e6 : 0) + n.degree(false),
        ...n.renderedPosition(), w: String(n.data('text')).length * 6.2 + 8 })).sort((a, b) => b.rank - a.rank);
      const fit = fitting(ranked);
      for (const n of ranked) { if (fit.has(n.id)) named.add(n.id); else if (n.rank < 2e6) named.delete(n.id); }
    }
    if (zoom >= 0.85) {
      const edges = cy.edges().filter((e) => inside(e.source().position()) && inside(e.target().position()));
      if (edges.length <= MOST_EDGES) edges.forEach((e) => { named.add(e.id()); });
    }
  }
  cy.batch(() => {
    for (const id of lastNamed) {
      if (!named.has(id)) {
        const el = cy.getElementById(id);
        if (el.nonempty()) el.removeClass('named');
      }
    }
    for (const id of named) {
      const el = cy.getElementById(id);
      if (el.empty()) continue;
      if (el.data('grow') !== grow) el.data({ grow, font: (el.isNode() ? 11 : 9) * grow });
      if (!el.hasClass('named')) el.addClass('named');
    }
  });
  lastNamed = named;
}
