// Remembers in this browser where everything was, so the next visit shows the
// graph at once instead of after a layout, and as it was left.
import { saved, save, state } from '../model/state.ts';
import type { Point, VKey, Vertex } from '../model/types.ts';

const ENOUGH = 0.9; // of the vertices have to have a place, and as many edges be there
const MOST = 10000; // vertices to remember, about 250 KB

/** What is kept: places by a short hash of the vertex, so no ids or labels are written down. */
interface Kept {
  graph: string;
  edges: number;
  at: Record<string, [number, number]>;
  grown?: number; // of the layout; see arrange.ts
}

/** A 53-bit hash (cyrb53), in base 36. Two that are the same only share a place. */
export function short(text: string) {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

// Another graph can have the same ids: the label tells most of those apart.
const hashOf = (v: Vertex) => short(`${v.key}\n${v.label}`);
const graph = () => short(`${state.info.url}\n${state.info.source}`);
const alike = (a: number, b: number) => Math.min(a, b) >= ENOUGH * Math.max(a, b);

function kept(): Kept | null {
  const was = saved<Kept | null>('places', null);
  return was?.graph === graph() ? was : null;
}

/** Where these vertices were at the last visit. Empty if that was not much the same graph. */
export function remembered(vertices: Vertex[]): Map<string, Point> {
  const was = vertices.length ? kept() : null;
  const at = new Map<string, Point>();
  if (!was || !alike(was.edges, state.edges.size)) return at;
  for (const v of vertices) {
    const p = was.at[hashOf(v)];
    if (p) at.set(v.key, { x: p[0], y: p[1] });
  }
  if (at.size < ENOUGH * vertices.length) at.clear();
  return at;
}

/** What remember() was told of the layout that those places are from. */
export const rememberedGrowth = () => kept()?.grown ?? 1;

/** Keeps where everything is. What is not on the canvas, such as a hidden label, stays where it was. */
export function remember(placeOf: (key: VKey) => Point | undefined, grown = 1) {
  if (!state.vertices.size || state.vertices.size > MOST) return;
  const before = kept()?.at ?? {};
  const at: Kept['at'] = {};
  for (const v of state.vertices.values()) {
    const [id, p] = [hashOf(v), placeOf(v.key)];
    const place: [number, number] | undefined = p ? [Math.round(p.x), Math.round(p.y)] : before[id];
    if (place) at[id] = place;
  }
  // Storage can be full or switched off. The next visit then waits for a layout, as the first one did.
  try { save('places', { graph: graph(), edges: state.edges.size, at, grown } satisfies Kept); } catch { /* not kept */ }
}
