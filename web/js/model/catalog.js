// Questions about the loaded elements: their labels, keys and types.
import { state } from './state.js';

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

/** Properties with more than one type on one label: [{label, key, types: [{type, elements}]}], the usual type first. */
export function mixedTypes() {
  const out = [];
  for (const map of [state.vertices, state.edges]) {
    const seen = new Map();
    for (const el of map.values()) {
      for (const p of el.props) {
        const id = JSON.stringify([el.label, p.key]);
        if (!seen.has(id)) seen.set(id, { label: el.label, key: p.key, types: new Map() });
        const { types } = seen.get(id);
        if (!types.has(p.value.t)) types.set(p.value.t, new Set());
        types.get(p.value.t).add(el.key);
      }
    }
    for (const s of seen.values()) {
      if (s.types.size > 1) out.push({ ...s, types: [...s.types].map(([type, keys]) => ({ type, elements: [...keys] })).sort((a, b) => b.elements.length - a.elements.length) });
    }
  }
  return out;
}

export const edgesOf = (key) => [...state.edges.values()].filter((e) => e.from === key || e.to === key);
