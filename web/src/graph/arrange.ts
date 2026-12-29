// Gives everything a place, with the layout running in a worker.
import type cytoscape from 'cytoscape';
import { state, vKey } from '../model/state.ts';
import { latest } from '../model/steps.ts';
import { $, messageOf, plural, toast } from '../lib/dom.ts';
import { aside, busy } from './busy.ts';
import { fitted, fly, inside, land } from './camera.ts';
import { connecting } from './connect.ts';
import { calm, cy, reveal, visibleOnScreen } from './engine.ts';
import { places } from './place.ts';
import { remember } from './memory.ts';
import { rings } from './rings.ts';
import { HUGE, LARGE, type LayoutAnswer, type LayoutRequest } from './layout.ts';
import type { Point } from '../model/types.ts';

let worker: Worker | null = null;
let running = false; // a layout is being worked out
let narrowed = false; // that layout is of a narrowed view
let refining = false; // a rough one is on screen meanwhile, which can be used
let unfinished = false; // the whole graph still has the places of a rough one
let pending = false; // one is wanted once the canvas is on screen
let spinning: ReturnType<typeof setTimeout> | undefined;
let soon: ReturnType<typeof setTimeout> | undefined;
let keeping: ReturnType<typeof setTimeout> | undefined;
// How many times as large the last layout was made to have vertices off the edges, for the
// whole graph and for a narrowed view. The next one that starts from there first takes that
// off again, or each would make the graph larger than the last.
const grown = { whole: 1, part: 1 };
let shownAt = ''; // where the canvas looked when the rough layout came

const scope = () => (state.visible ? 'part' : 'whole');

/** The graph is as it was at the last visit. */
export const asLeft = (was: number) => { grown.whole = was; };

export const arranging = () => running && !refining;
export const arrangeWanted = () => pending;

const looking = () => JSON.stringify([cy.zoom(), cy.pan()]);

/** Starts the worker, so that its script is there by the time the graph is. */
export function prepare() {
  worker ??= new Worker(new URL('./layout.worker.ts', import.meta.url), { type: 'module' });
  return worker;
}

/** Gives up on the layout under way. Stopping the worker is the one way to do that. */
function stop() {
  if (running) { worker?.terminate(); worker = null; }
  running = refining = false;
}

/** Everything is back where it was, and the layout of a narrowed view must not move it. */
export function dropNarrowed() {
  notSoon();
  clearTimeout(spinning);
  if (narrowed) stop();
}

function ask(message: LayoutRequest, onRough: (points: Map<string, Point>) => void): Promise<LayoutAnswer> {
  stop(); // only one layout counts, the last
  const w = prepare();
  running = true;
  return new Promise((resolve, reject) => {
    w.onmessage = ({ data }: MessageEvent<LayoutAnswer>) => {
      if (data.rough) { onRough(data.points); return; }
      running = false;
      resolve(data);
    };
    w.onerror = (ev) => { running = false; worker = null; reject(new Error(`The layout failed: ${ev.message}`)); };
    w.postMessage(message);
  });
}

/** Lays the graph out once it has been quiet for a moment, after elements came or went. */
export function arrangeSoon() {
  clearTimeout(soon);
  // From where things are, there is only the better layout, which takes too long for
  // this many. What is new has its place near a neighbor, and the rest stays.
  if (cy.elements().length > HUGE) return;
  soon = setTimeout(() => void arrange({ keep: true }), 150);
}

/** Something else decides about the places now. */
export const notSoon = () => { clearTimeout(soon); };

const MOST_IN_RINGS = 1500; // vertices. Beyond that the rings are too wide to read

/** The vertex that rings go around: the selected one, else the one that was gone into, else the one with the most edges. */
function middleOfRings() {
  const chosen = cy.nodes(':selected');
  if (chosen.length === 1) return chosen.first();
  const step = latest();
  const into = step?.how === 'id' && typeof step.what !== 'string' && step.what[0] ? cy.getElementById(vKey(step.what[0])) : null;
  return into?.nonempty() ? into : cy.nodes().max((n) => n.degree(false)).ele;
}

const joins = () => cy.edges().map((e): [string, string] => [e.data('source') as string, e.data('target') as string]);

/** Notes how much larger the layout made the graph, unless refine() will leave things as they are. */
const grew = (by: number) => { if (!refining || !connecting.from) grown[scope()] = by; };

/** The vertices as the layout takes them: where they are, in a graph that is made so many times smaller, and how large. */
function sized(by: number) {
  const roomy = cy.nodes().length <= 300; // then every label gets room of its own
  return cy.nodes().map((n) => ({ id: n.id(), x: n.position().x / by, y: n.position().y / by, w: roomy ? Math.max(26, String(n.data('text')).length * 6.2) : 26, h: roomy ? 46 : 26 }));
}

/** Lays the graph out. keep starts from where things are, so they move less. */
export async function arrange({ keep = false } = {}) {
  notSoon();
  if (!visibleOnScreen()) { pending = true; return; }
  pending = false;
  clearTimeout(spinning);
  if (cy.nodes().empty()) { stop(); busy(null); return; }
  land();
  cy.resize();
  narrowed = Boolean(state.visible);
  const count = cy.nodes().length;
  const blank = $('#canvas').classList.contains('blank');
  if (state.prefs.arrangement === 'rings' && count <= MOST_IN_RINGS) { // done in no time, so right here
    stop();
    grown[scope()] = 1;
    settle(rings(cy.nodes().map((n) => n.id()), joins(), middleOfRings().id()), blank);
    if (!state.visible) unfinished = false;
    reveal();
    busy(null);
    keepNow();
    return;
  }
  const saying = `Arranging ${plural(count, 'vertex', 'vertices')}…`;
  // Small graphs are done before a spinner would be of any use.
  if (!$('#busy').hidden || cy.elements().length > LARGE) busy(saying);
  else spinning = setTimeout(() => busy(saying), 250);
  const nodes = sized(keep ? grown[scope()] : 1);
  let points: Map<string, Point> | undefined;
  try {
    const answer = await ask({ nodes, edges: joins(), keep }, (rough) => {
      grown[scope()] = 1;
      settle(rough, blank);
      reveal();
      refining = true;
      if (!state.visible) unfinished = true;
      shownAt = looking();
      aside('Tidying up…');
    });
    ({ points } = answer);
    grew(answer.grown);
  } catch (e) { toast(messageOf(e), 'error'); }
  clearTimeout(spinning);
  if (points && !state.visible) unfinished = false;
  if (points) { if (refining) refine(points); else settle(points, blank); }
  refining = false;
  const waited = !$('#busy').hidden;
  reveal();
  busy(null, waited && points ? `${plural(count, 'vertex', 'vertices')} and ${plural(cy.edges().length, 'edge')}, ready` : '');
  if (points) keepNow();
}

/** The nodes that have a new place. Some may have come or gone in the meantime. */
const among = (points: Map<string, Point>) => cy.nodes().filter((n) => points.has(n.id())) as cytoscape.NodeCollection;

function settle(points: Map<string, Point>, blank: boolean) {
  if (state.visible) places.scattered = true;
  places.left.clear();
  land();
  if (!blank) stay(points);
  if (calm || blank || cy.nodes().length > 400) {
    among(points).positions((n) => points.get(n.id()) ?? n.position());
    cy.viewport(fitted());
  } else fly(points);
}

/**
 * Shifts a layout to where one looks. The selected vertex keeps its place, and
 * the others come to it: a layout knows nothing of the screen, and in a large
 * graph the way to where it happens to be is many screens long.
 */
function stay(points: Map<string, Point>) {
  const seen = cy.extent();
  const chosen = cy.nodes(':selected').filter((n) => points.has(n.id())) as cytoscape.NodeCollection;
  const node = chosen.nonempty() ? chosen.first() : null;
  const to = node && inside(seen, node.position()) ? { ...node.position() } : middle([{ x: seen.x1, y: seen.y1 }, { x: seen.x2, y: seen.y2 }]);
  const from = { ...(node && points.get(node.id())) ?? middle([...points.values()]) };
  for (const p of points.values()) { p.x += to.x - from.x; p.y += to.y - from.y; }
}

function middle(at: Point[]): Point {
  const [xs, ys] = [at.map((p) => p.x), at.map((p) => p.y)];
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

/** Puts the better places in. Someone who looked closer meanwhile keeps what they look at where it is. */
function refine(points: Map<string, Point>) {
  if (connecting.from) { unfinished = true; return; } // the vertex to connect to should not move away
  land();
  const anchor = looking() === shownAt ? null : lookedAt();
  const before = anchor && { ...anchor.renderedPosition() };
  among(points).positions((n) => points.get(n.id()) ?? n.position());
  if (!anchor || !before) { cy.viewport(fitted()); return; }
  const now = anchor.renderedPosition();
  cy.panBy({ x: before.x - now.x, y: before.y - now.y });
}

/** The selected vertex, or the one nearest to the middle of the screen. */
function lookedAt(): cytoscape.NodeSingular | null {
  const chosen = cy.nodes(':selected');
  if (chosen.nonempty()) return chosen.first();
  const { x1, y1, x2, y2 } = cy.extent();
  const far = (n: cytoscape.NodeSingular) => Math.hypot(n.position().x - (x1 + x2) / 2, n.position().y - (y1 + y2) / 2);
  let best: { n: cytoscape.NodeSingular; d: number } | null = null;
  for (const n of cy.nodes().toArray()) { const d = far(n); if (!best || d < best.d) best = { n, d }; }
  return best?.n ?? null;
}

/** Someone moved a vertex: from here on the places are theirs, and no better layout should undo that. */
export function moved() {
  if (refining) { stop(); busy(null); }
  if (!state.visible) unfinished = false;
  keepPlaces();
}

/** Keeps the places of the whole graph for the next visit. */
function keepNow() {
  clearTimeout(keeping);
  if (running || unfinished || state.visible || !places.wide) return; // not the places it will have, or only some
  remember((key) => { const n = cy.getElementById(key); return n.nonempty() ? n.position() : undefined; }, grown.whole);
}

/** The same, once things have been quiet for a moment. */
export function keepPlaces() {
  clearTimeout(keeping);
  keeping = setTimeout(keepNow, 300);
}
