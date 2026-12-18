/* global cytoscape */
// The map of how labels connect.
import { styleOf } from '../model/look.js';
import { css } from '../graph/engine.js';

let cy = null;

export function fitMap() {
  if (!cy) return;
  cy.resize();
  cy.fit(undefined, 30);
  if (cy.zoom() > 1.3) { cy.zoom(1.3); cy.center(); }
}

export function clearMap() {
  cy?.destroy();
  cy = null;
}

/** Points out one label on the map and fades the rest: a vertex label with what it connects to, or every edge of an edge label with their ends. */
export function pointOut(chosen) {
  if (!cy) return;
  cy.elements().removeClass('faded chosen');
  if (!chosen) return;
  const own = chosen.kind === 'v' ? cy.getElementById(`v${chosen.label}`) : cy.edges().filter((e) => e.data('text') === chosen.label);
  if (own.empty()) return;
  own.addClass('chosen');
  const near = chosen.kind === 'v' ? own.closedNeighborhood() : own.union(own.connectedNodes());
  cy.elements().not(near).addClass('faded');
}

const text = () => ({ 'font-family': css('--sans'), 'text-outline-color': css('--canvas'), 'text-outline-width': 2 });

/** Draws a schema in a box. chosen gets the kind ('v' or 'e') and label that is clicked, or nothing for a click beside them. */
export function drawMap(container, schema, chosen) {
  clearMap();
  const known = new Set(schema.vertices.map((l) => l.label));
  cy = cytoscape({ container, autounselectify: true, minZoom: 0.1, maxZoom: 3,
    elements: [
      ...schema.vertices.map((l) => ({ data: { id: `v${l.label}`, text: `${l.label} (${l.count.toLocaleString('en')})`, ...styleOf(l.label) } })),
      ...schema.connections.filter((c) => known.has(c.from) && known.has(c.to)).map((c, i) => ({ data: { id: `c${i}`, source: `v${c.from}`, target: `v${c.to}`, text: c.edge } }))],
    style: [
      { selector: 'node', style: { ...text(), label: 'data(text)', 'background-color': 'data(color)', shape: 'data(shape)', width: 30, height: 30, color: css('--ink'), 'font-size': 12, 'text-valign': 'bottom', 'text-margin-y': 5 } },
      { selector: 'edge', style: { ...text(), label: 'data(text)', width: 1.5, 'line-color': css('--wire'), 'target-arrow-color': css('--wire'), 'target-arrow-shape': 'triangle', 'curve-style': 'bezier', 'font-size': 10, color: css('--dim'), 'text-rotation': 'autorotate' } },
      { selector: 'node.chosen', style: { 'border-width': 3, 'border-color': css('--accent'), 'font-weight': 600 } },
      { selector: 'edge.chosen', style: { width: 3, 'line-color': css('--accent'), 'target-arrow-color': css('--accent'), color: css('--ink') } },
      { selector: '.faded', style: { opacity: 0.25 } }],
    layout: { name: 'fcose', animate: false, padding: 30, nodeSeparation: 120, idealEdgeLength: 130 } });
  fitMap();
  cy.on('tap', 'node', (ev) => chosen('v', ev.target.id().slice(1)));
  cy.on('tap', 'edge', (ev) => chosen('e', ev.target.data('text')));
  cy.on('tap', (ev) => { if (ev.target === cy) chosen(); });
}
