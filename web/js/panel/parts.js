// Pieces that several panels are made of.
import { element, isVertex } from '../model/state.js';
import { select } from '../model/scope.js';
import { nameOf, styleOf } from '../model/look.js';
import { $, copy, h, plural, swatch } from '../lib/dom.js';
import { elementJSON, same, show } from '../lib/value.js';

export const pane = () => $('#right');

export function elementLink(key) {
  const el = element(key);
  if (!el) return h('span', {}, '(gone)');
  return h('button', { class: 'link el', onclick: () => select([key], { reveal: true }) }, isVertex(key) && swatch(styleOf(el.label)), nameOf(key));
}

export function copyJSON(els) {
  const all = els.map(elementJSON);
  copy(JSON.stringify(all.length === 1 ? all[0] : all, null, 2), all.length === 1 ? 'JSON copied' : `JSON of ${all.length.toLocaleString('en')} elements copied`);
}

const listed = (props, key) => props.filter((p) => p.key === key).map((p) => p.value);

/** The keys whose values differ between two lists of properties. */
export const differing = (a, b) => [...new Set([...a, ...b].map((p) => p.key))].filter((k) => !same(listed(a, k), listed(b, k)));

/** Says what properties are now: "age is now 5; name is now gone". */
export const nowText = (keys, props) => keys.map((k) => `${k} is now ${listed(props, k).map(show).join(', ') || 'gone'}`).join('; ');

/** Says how many: "2 vertices and 1 edge". */
export const countText = (vertices, edges) => [vertices && plural(vertices, 'vertex', 'vertices'), edges && plural(edges, 'edge')].filter(Boolean).join(' and ');

/** The two ends of an edge. */
export const endsOf = (from, to) => h('div', { class: 'ends' }, h('span', { class: 'quiet' }, 'from'), elementLink(from), to && [h('span', { class: 'quiet' }, 'to'), elementLink(to)]);
