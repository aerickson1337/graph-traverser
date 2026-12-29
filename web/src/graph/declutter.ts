// The layout keeps vertices off each other but knows nothing about edges, so a
// vertex can end up on top of an edge it has no part in. This moves them apart.
const GAP = 28; // from the middle of a vertex to an edge that is not its own
const APART = 58; // between the middles of two vertices
const MAX_WORK = 4e7; // vertex-edge pairs to look at in total, about a quarter second

/** A point that the functions here move. */
export interface Spot { x: number; y: number }

/** An edge, between two of the same points. */
export type Link = readonly [Spot, Spot];

/** Where on the line from a to b the point p is closest, and how far away that is. */
function nearest(p: Spot, a: Spot, b: Spot) {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const length = dx * dx + dy * dy;
  const t = length ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length)) : 0;
  const [x, y] = [p.x - a.x - t * dx, p.y - a.y - t * dy];
  return { t, x, y, distance: Math.hypot(x, y), nx: -dy, ny: dx };
}

/** Counts the vertices that sit on an edge they are not an end of. */
export function countCovered(points: Spot[], links: Link[], gap = GAP) {
  let n = 0;
  for (const p of points) for (const [a, b] of links) if (p !== a && p !== b && nearest(p, a, b).distance < gap - 1) n++;
  return n;
}

function pushOffEdges(points: Spot[], links: Link[]) {
  let n = 0;
  for (const p of points) {
    for (const [a, b] of links) {
      if (p === a || p === b) continue;
      // Most pairs are far apart, and this is much cheaper than measuring.
      // The ends move as this goes, so the box is measured each time.
      if (p.x < Math.min(a.x, b.x) - GAP || p.x > Math.max(a.x, b.x) + GAP || p.y < Math.min(a.y, b.y) - GAP || p.y > Math.max(a.y, b.y) + GAP) continue;
      const c = nearest(p, a, b);
      if (c.distance >= GAP - 1) continue;
      n++;
      // Right on the line there is no direction to prefer, so take one across it.
      const across = c.distance < 0.01;
      const [x, y] = across ? [c.nx, c.ny] : [c.x, c.y];
      const size = Math.hypot(x, y) || 1;
      const push = (GAP - c.distance) / size;
      p.x += x * push * 0.5;
      p.y += y * push * 0.5;
      a.x -= x * push * 0.3 * (1 - c.t);
      a.y -= y * push * 0.3 * (1 - c.t);
      b.x -= x * push * 0.3 * c.t;
      b.y -= y * push * 0.3 * c.t;
    }
  }
  return n;
}

const cellKey = (x: number, y: number) => `${x},${y}`;

/** Moves overlapping points apart. Returns whether any pair overlapped. */
function pushApart(points: Spot[]) {
  if (points.length < 2) return false;
  const cells = new Map<string, number[]>();
  for (let i = 0; i < points.length; i++) {
    const p = points[i] as Spot;
    const key = cellKey(Math.floor(p.x / APART), Math.floor(p.y / APART));
    let bucket = cells.get(key);
    if (!bucket) cells.set(key, bucket = []);
    bucket.push(i);
  }
  let moved = false;
  for (let i = 0; i < points.length; i++) {
    const p = points[i] as Spot;
    const cx = Math.floor(p.x / APART);
    const cy = Math.floor(p.y / APART);
    for (let ox = -1; ox <= 1; ox++) {
      for (let oy = -1; oy <= 1; oy++) {
        for (const j of cells.get(cellKey(cx + ox, cy + oy)) ?? []) {
          if (j <= i) continue;
          const q = points[j] as Spot;
          let [x, y] = [q.x - p.x, q.y - p.y];
          let d = Math.hypot(x, y);
          if (d >= APART) continue;
          if (d < 0.01) [x, y, d] = [Math.cos(i + j), Math.sin(i + j), 1];
          const push = (APART - Math.min(d, APART)) / d / 2;
          p.x -= x * push; p.y -= y * push;
          q.x += x * push; q.y += y * push;
          moved = true;
        }
      }
    }
  }
  return moved;
}

/** Gives points that are packed too tightly the room they need, in place. */
export function spread(points: Spot[]) {
  const [xs, ys] = [points.map((p) => p.x), points.map((p) => p.y)];
  const area = (Math.max(...xs) - Math.min(...xs)) * (Math.max(...ys) - Math.min(...ys));
  const scale = Math.sqrt((points.length * APART * APART * 1.6) / Math.max(1, area));
  if (scale > 1) for (const p of points) { p.x *= scale; p.y *= scale; }
  const rounds = Math.min(60, Math.ceil(1e8 / points.length ** 2));
  for (let i = 0; i < rounds; i++) if (!pushApart(points)) break;
}

/**
 * Moves points, in place, until none covers a link, or as few as it can manage:
 * in a dense graph some always will. Links are pairs of those same points. Returns how
 * many times as large it made the whole for that.
 */
export function declutter(points: Spot[], links: Link[]) {
  const real = links.filter(([a, b]) => a !== b);
  // With more edges than this some always cross a vertex, and more room only makes everything smaller.
  const hopeful = real.length < 3 * points.length;
  const work = points.length * (real.length + points.length / 2);
  const rounds = Math.min(240, Math.floor((hopeful ? MAX_WORK : MAX_WORK / 10) / Math.max(1, work)));
  let grown = 1;
  let best: { n: number; at: [number, number][]; grown: number } = { n: Infinity, at: [], grown };
  for (let i = 0; i < rounds && best.n > 0; i++) {
    // Stuck? A little more room usually helps.
    if (hopeful && i && i % 60 === 0) { grown *= 1.15; for (const p of points) { p.x *= 1.15; p.y *= 1.15; } }
    const at = points.map((p): [number, number] => [p.x, p.y]);
    const n = pushOffEdges(points, real);
    if (n < best.n) best = { n, at, grown };
    if (n) pushApart(points);
  }
  best.at.forEach(([x, y], i) => { const p = points[i] as Spot; p.x = x; p.y = y; });
  return best.grown;
}
