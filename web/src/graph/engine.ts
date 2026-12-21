// The Cytoscape instance, and what things look like in it.
import cytoscape from 'cytoscape';
import fcose from 'cytoscape-fcose';
import { $ } from '../lib/dom.ts';
import type { Key } from '../model/types.ts';

/** A value of the theme. */
export const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// The schema's map uses it here. The graph's own layout runs in layout.worker.ts.
cytoscape.use(fcose);

export const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

// With thousands of edges, curves and arrows take long to draw and cannot be told
// apart anyway. The ones that are selected or labeled still have them.
let plain = false;

const look = (): cytoscape.StylesheetJson => [
  { selector: 'node', style: {
    'background-color': 'data(color)', shape: 'data(shape)' as cytoscape.Css.NodeShape, width: 26, height: 26,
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

// Made in create(), before anything else runs.
export let cy: cytoscape.Core;

/** The key of an element on the canvas, which is its id there. */
// The canvas has no types of its own: this is where its ids become keys.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters -- the caller knows which kind of element it has
export const keyOf = <K extends Key = Key>(el: { id(): string }) => el.id() as K;

// Until it is mounted, the graph is there but nothing draws or styles it. A large
// one takes a second or more to draw, for nothing while it has no places yet.
let mounted = false;

export function create(container: HTMLElement) {
  mounted = false;
  cy = cytoscape({ container, headless: true, styleEnabled: true, style: [], minZoom: 0.05, maxZoom: 4, boxSelectionEnabled: true });
  // The grid behind the graph moves along with it.
  cy.on('pan', () => { const { x, y } = cy.pan(); if (container.parentElement) container.parentElement.style.backgroundPosition = `${x % 80}px ${y % 80}px`; });
}

export const restyle = () => { if (mounted) cy.style(look()); };

/** Puts the graph on screen, where it has its places. */
export function reveal() {
  const container = $('#canvas');
  if (!mounted) {
    mounted = true;
    cy.mount(container);
    Object.assign(container, { _cyreg: { cy } }); // as before: mount() drops it, and the tests find the graph there
    restyle();
  }
  container.classList.remove('blank');
}

/** Switches between the plain look and the full one, by how many edges there are. */
export function suit(edges: number) {
  if (plain === edges > 3000) return;
  plain = !plain;
  restyle();
}
