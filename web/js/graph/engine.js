/* global cytoscape */
// The Cytoscape instance, and what things look like in it.
import { $ } from '../lib/dom.js';

/** A value of the theme. */
export const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// With thousands of edges, curves and arrows take long to draw and cannot be told
// apart anyway. The ones that are selected or labeled still have them.
let plain = false;

const look = () => [
  { selector: 'node', style: {
    'background-color': 'data(color)', shape: 'data(shape)', width: 26, height: 26,
    color: css('--ink'), 'font-size': 'data(font)', 'font-family': css('--sans'), 'text-valign': 'bottom', 'text-margin-y': 4,
    'text-outline-color': css('--canvas'), 'text-outline-width': 2, 'min-zoomed-font-size': 7,
    'border-width': 0, 'overlay-opacity': 0 } },
  { selector: 'edge', style: {
    width: 1.5, 'line-color': css('--wire'), 'target-arrow-color': css('--wire'), 'target-arrow-shape': 'triangle', 'arrow-scale': 0.9,
    'curve-style': plain ? 'haystack' : 'bezier', 'haystack-radius': 0, 'font-size': 'data(font)', color: css('--dim'), 'font-family': css('--sans'),
    'text-rotation': 'autorotate', 'text-outline-color': css('--canvas'), 'text-outline-width': 2, 'min-zoomed-font-size': 8, 'overlay-opacity': 0 } },
  { selector: '.named, .hover', style: { label: 'data(text)', 'z-index': 5 } },
  { selector: 'edge.named, edge.hover, edge:selected', style: { 'curve-style': 'bezier' } },
  { selector: 'node:selected', style: { 'border-width': 3, 'border-color': css('--ink'), 'font-weight': 'bold', 'z-index': 10 } },
  { selector: 'edge.near', style: { width: 2, 'line-color': css('--ink'), 'target-arrow-color': css('--ink') } },
  { selector: 'edge:selected', style: { width: 3, 'line-color': css('--ink'), 'target-arrow-color': css('--ink'), color: css('--ink') } },
  { selector: '.faded', style: { opacity: 0.4 } },
  { selector: '.added', style: { 'underlay-color': css('--added'), 'underlay-opacity': 0.45, 'underlay-padding': 7 } },
  { selector: '.changed', style: { 'underlay-color': css('--changed'), 'underlay-opacity': 0.5, 'underlay-padding': 7 } },
  { selector: '.source', style: { 'border-width': 3, 'border-color': css('--ink'), 'border-style': 'dashed' } },
  { selector: '.target', style: { 'border-width': 4, 'border-color': css('--ink'), 'z-index': 10 } },
];

export const visibleOnScreen = () => $('#canvas').clientWidth > 0;

export let cy;

export function create(container) {
  cy = cytoscape({ container, style: look(), minZoom: 0.05, maxZoom: 4, boxSelectionEnabled: true });
  // The grid behind the graph moves along with it.
  cy.on('pan', () => { const { x, y } = cy.pan(); container.parentElement.style.backgroundPosition = `${x % 80}px ${y % 80}px`; });
}

export const restyle = () => cy.style(look());

/** Switches between the plain look and the full one, by how many edges there are. */
export function suit(edges) {
  if (plain === edges > 3000) return;
  plain = !plain;
  restyle();
}
