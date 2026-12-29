// A layout in rings around one vertex: what it is joined to, then what those are, and so on.
import type { Point } from '../model/types.ts';

const APART = 78; // between two vertices next to each other on a ring, which leaves room for a caption
const STEP = 130; // the least from one ring to the next
const TURN = 2 * Math.PI;
const SWEEPS = 6; // enough for the order to settle

/** The steps from root to each vertex. What cannot be reached is one step beyond the last. */
function depths(ids: string[], near: Map<string, string[]>, root: string) {
  const at = new Map([[root, 0]]);
  for (const id of at.keys()) for (const other of near.get(id) ?? []) if (!at.has(other)) at.set(other, (at.get(id) ?? 0) + 1);
  const beyond = Math.max(...at.values()) + 1;
  for (const id of ids) if (!at.has(id)) at.set(id, beyond);
  return at;
}

/** The middle of some directions, or null if they cancel out. */
function mean(angles: number[]) {
  const [x, y] = [angles.reduce((s, a) => s + Math.cos(a), 0), angles.reduce((s, a) => s + Math.sin(a), 0)];
  return Math.hypot(x, y) < 1e-6 ? null : Math.atan2(y, x);
}

const whole = (a: number) => ((a % TURN) + TURN) % TURN;

/** Directions as near as can be to the wanted ones, which are in order, with at least gap between any two. */
export function spaced(wanted: number[], gap: number): number[] {
  const n = wanted.length;
  if (n * gap >= TURN * 0.999) return wanted.map((_, i) => (wanted[0] ?? 0) + (i * TURN) / n);
  // The ring is cut open where the most room is, and is a line from there.
  const room = wanted.map((a, i) => (i ? a - (wanted[i - 1] ?? 0) : a + TURN - (wanted[n - 1] ?? 0)));
  const cut = room.indexOf(Math.max(...room));
  const line = wanted.map((_, i) => { const j = (cut + i) % n; return (wanted[j] ?? 0) + (j < cut ? TURN : 0) - i * gap; });
  // Those too close to each other share the difference: each run of them has one middle.
  const runs: { sum: number; n: number }[] = [];
  for (const a of line) {
    let run = { sum: a, n: 1 };
    for (let last = runs.at(-1); last && last.sum / last.n > run.sum / run.n; last = runs.at(-1)) { runs.pop(); run = { sum: last.sum + run.sum, n: last.n + run.n }; }
    runs.push(run);
  }
  const placed = runs.flatMap((r) => Array.from({ length: r.n }, () => r.sum / r.n)).map((a, i) => a + i * gap);
  const over = Math.max(0, (placed[n - 1] ?? 0) - (placed[0] ?? 0) + gap - TURN); // the ends met behind
  return wanted.map((_, i) => { const k = (i - cut + n) % n; return (placed[k] ?? 0) - (over * k) / Math.max(1, n - 1); });
}

/** Where each vertex goes. Each is as near as can be to what it is joined to on the ring inside its own. */
export function rings(ids: string[], edges: [string, string][], root: string): Map<string, Point> {
  const near = new Map<string, string[]>(ids.map((id) => [id, []]));
  for (const [a, b] of edges) if (a !== b) { near.get(a)?.push(b); near.get(b)?.push(a); }
  const depth = depths(ids, near, root);
  const all: string[][] = [];
  for (const id of depth.keys()) (all[depth.get(id) ?? 0] ??= []).push(id);
  let radius = 0;
  const radii = all.map((ring, d) => { if (d) radius = Math.max(radius + STEP, (ring.length * APART) / TURN); return radius; });
  const angle = new Map<string, number>([[root, 0]]);
  const towards = (id: string, d: number) => mean((near.get(id) ?? []).filter((x) => depth.get(x) === d && d > 0).flatMap((x) => angle.get(x) ?? []));

  /** Puts a ring in the order of the directions its vertices would have. The innermost is spread evenly. */
  const settle = (d: number, want: (id: string, i: number) => number) => {
    const ring = all[d] ?? [];
    const wish = new Map(ring.map((id, i) => [id, whole(want(id, i))]));
    ring.sort((a, b) => (wish.get(a) ?? 0) - (wish.get(b) ?? 0));
    const gap = d === 1 ? TURN / ring.length : Math.min(TURN / ring.length, APART / (radii[d] ?? 1));
    spaced(ring.map((id) => wish.get(id) ?? 0), gap).forEach((a, i) => { const id = ring[i]; if (id !== undefined) angle.set(id, whole(a)); });
  };
  /** How far the edges reach around the rings, all together. */
  const reach = () => edges.reduce((sum, [a, b]) => {
    if (a === root || b === root) return sum;
    const apart = whole((angle.get(a) ?? 0) - (angle.get(b) ?? 0));
    return sum + Math.min(apart, TURN - apart);
  }, 0);

  const outward = () => { for (let d = 2; d < all.length; d++) settle(d, (id, i) => towards(id, d - 1) ?? angle.get(id) ?? (i * TURN) / (all[d]?.length ?? 1)); };
  settle(1, (_, i) => (i * TURN) / (all[1]?.length ?? 1) - TURN / 4);
  outward();
  let best = { reach: reach(), angle: new Map(angle) };
  for (let i = 0; i < SWEEPS && all.length > 2; i++) {
    for (let d = all.length - 2; d > 0; d--) settle(d, (id) => towards(id, d + 1) ?? angle.get(id) ?? 0);
    outward();
    const now = reach();
    if (now < best.reach) best = { reach: now, angle: new Map(angle) };
  }
  return new Map(ids.map((id) => { const [a, r] = [best.angle.get(id) ?? 0, radii[depth.get(id) ?? 0] ?? 0]; return [id, { x: r * Math.cos(a), y: r * Math.sin(a) }]; }));
}
