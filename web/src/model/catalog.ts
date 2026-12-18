// Questions about the loaded elements: their labels, keys and types.
import { state } from './state.ts';
import type { Element, Key, Kind } from './types.ts';

/** Labels with how many have each, most first. */
export function countLabels(map: ReadonlyMap<unknown, { label: string }>): [string, number][] {
  const out = new Map<string, number>();
  for (const el of map.values()) out.set(el.label, (out.get(el.label) ?? 0) + 1);
  return [...out].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

/** Property keys on a label, most common first, with the type each usually has. */
export function keysFor(kind: Kind, label: string) {
  const seen = new Map<string, { key: string; n: number; types: Map<string, number> }>();
  for (const el of (kind === 'vertex' ? state.vertices : state.edges).values()) {
    if (el.label !== label) continue;
    for (const p of el.props) {
      const k = seen.get(p.key) ?? { key: p.key, n: 0, types: new Map<string, number>() };
      k.n++;
      k.types.set(p.value.t, (k.types.get(p.value.t) ?? 0) + 1);
      seen.set(p.key, k);
    }
  }
  return [...seen.values()].sort((a, b) => b.n - a.n)
    .map((k) => ({ key: k.key, type: [...k.types].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'string' }));
}

/** A property with more than one type on one label, the usual type first. */
export interface Mixed {
  label: string;
  key: string;
  types: { type: string; elements: Key[] }[];
}

export function mixedTypes(): Mixed[] {
  const out: Mixed[] = [];
  for (const map of [state.vertices, state.edges] as Map<Key, Element>[]) {
    const seen = new Map<string, { label: string; key: string; types: Map<string, Set<Key>> }>();
    for (const el of map.values()) {
      for (const p of el.props) {
        const id = JSON.stringify([el.label, p.key]);
        const s = seen.get(id) ?? { label: el.label, key: p.key, types: new Map<string, Set<Key>>() };
        seen.set(id, s);
        const keys = s.types.get(p.value.t) ?? new Set<Key>();
        s.types.set(p.value.t, keys.add(el.key));
      }
    }
    for (const s of seen.values()) {
      if (s.types.size > 1) out.push({ ...s, types: [...s.types].map(([type, keys]) => ({ type, elements: [...keys] })).sort((a, b) => b.elements.length - a.elements.length) });
    }
  }
  return out;
}

export const edgesOf = (key: Key) => [...state.edges.values()].filter((e) => e.from === key || e.to === key);
