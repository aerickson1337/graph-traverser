// Questions about the loaded elements: their labels, their keys, what matches a text.
import { state } from './state.js';
import { show } from '../lib/value.js';

export function countLabels(map) {
  const out = new Map();
  for (const el of map.values()) out.set(el.label, (out.get(el.label) ?? 0) + 1);
  return [...out].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Property keys on a label, most common first, with the type each usually has. */
export function keysFor(kind, label) {
  const seen = new Map();
  for (const el of (kind === 'vertex' ? state.vertices : state.edges).values()) {
    if (el.label !== label) continue;
    for (const p of el.props) {
      const k = seen.get(p.key) ?? { key: p.key, n: 0, types: {} };
      k.n++;
      k.types[p.value.t] = (k.types[p.value.t] ?? 0) + 1;
      seen.set(p.key, k);
    }
  }
  return [...seen.values()].sort((a, b) => b.n - a.n)
    .map((k) => ({ key: k.key, type: Object.entries(k.types).sort((a, b) => b[1] - a[1])[0][0] }));
}

const has = (text, q) => text.toLowerCase().includes(q);

/** The property that makes an element match, by its value or else by its name. */
export const matchingProp = (el, q) => el.props.find((p) => has(show(p.value), q)) ?? el.props.find((p) => has(p.key, q));

export function matches(el, q) {
  return el.label.toLowerCase().includes(q) || show(el.id).toLowerCase().includes(q)
    || matchingProp(el, q) !== undefined;
}

export const edgesOf = (key) => [...state.edges.values()].filter((e) => e.from === key || e.to === key);
