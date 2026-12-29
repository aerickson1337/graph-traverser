// Pieces that several panels are made of.
import { element, isVertex } from '../model/state.ts';
import { select } from '../model/scope.ts';
import { nameOf, styleOf } from '../model/look.ts';
import { $, copy, h, plural, swatch } from '../lib/dom.ts';
import { listed } from '../model/diff.ts';
import { elementJSON, show } from '../lib/value.ts';
import type { Element, Key, Prop } from '../model/types.ts';

export const pane = () => $('#right');

/** Closes the pane where it lies below the canvas, on a phone. Elsewhere its edge does that. */
export const closer = () => h('button', { class: 'icon close', 'aria-label': 'Close', onclick: () => select([]) }, '×');

export function elementLink(key: Key) {
  const el = element(key);
  if (!el) return h('span', {}, '(gone)');
  return h('button', { class: 'link el', onclick: () => select([key], { reveal: true }) }, isVertex(key) && swatch(styleOf(el.label)), nameOf(key));
}

export function copyJSON(els: Element[]) {
  const all = els.map(elementJSON);
  void copy(JSON.stringify(all.length === 1 ? all[0] : all, null, 2), all.length === 1 ? 'JSON copied' : `JSON of ${all.length.toLocaleString('en')} elements copied`);
}

/** Says what properties are now: "age is now 5; name is now gone". */
export const nowText = (keys: string[], props: Prop[]) => keys.map((k) => `${k} is now ${listed(props, k).map(show).join(', ') || 'gone'}`).join('; ');

/** Says how many: "2 vertices and 1 edge". */
export const countText = (vertices: number, edges: number) => [vertices && plural(vertices, 'vertex', 'vertices'), edges && plural(edges, 'edge')].filter(Boolean).join(' and ');

/** The two ends of an edge. */
export const endsOf = (from: Key, to?: Key | null) => h('div', { class: 'ends' }, h('span', { class: 'quiet' }, 'from'), elementLink(from), to && [h('span', { class: 'quiet' }, 'to'), elementLink(to)]);
