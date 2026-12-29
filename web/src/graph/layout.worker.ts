// Works out where everything goes, away from the page, which stays usable.
import cytoscape from 'cytoscape';
import fcose from 'cytoscape-fcose';
import layoutBase from 'layout-base';
import { declutter, spread } from './declutter.ts';
import { HUGE, LARGE, type LayoutAnswer, type LayoutRequest } from './layout.ts';

cytoscape.use(fcose);

// The layout does at least five rounds for each vertex, no matter what numIter
// says. With a thousand of them that takes most of a minute.
// eslint-disable-next-line @typescript-eslint/unbound-method -- called with its own this, below
const { initSpringEmbedder } = layoutBase.FDLayout.prototype;
layoutBase.FDLayout.prototype.initSpringEmbedder = function init(...args) {
  initSpringEmbedder.apply(this, args);
  this.maxIterations = layoutBase.FDLayoutConstants.MAX_ITERATIONS;
};

/** One of each pair that is joined. The rough layout only asks what is next to what. */
function pairs(edges: [string, string][]) {
  const seen = new Map<string, [string, string]>();
  for (const [a, b] of edges) if (a !== b) seen.set(a < b ? `${a}\n${b}` : `${b}\n${a}`, [a, b]);
  return [...seen.values()];
}

self.onmessage = ({ data: { nodes, edges, keep } }: MessageEvent<LayoutRequest>) => {
  const size = nodes.length + edges.length;
  const huge = size > HUGE;
  const drawn = huge ? pairs(edges) : edges;
  const cy = cytoscape({ headless: true, styleEnabled: true, layout: { name: 'preset' },
    style: [{ selector: 'node', style: { width: 'data(w)', height: 'data(h)' } }],
    elements: [...nodes.map((n) => ({ data: { id: n.id, w: n.w, h: n.h }, position: { x: n.x, y: n.y } })),
      ...drawn.map(([source, target], i) => ({ data: { id: `edge ${i}`, source, target } }))] });
  const run = (quality: 'draft' | 'default', randomize: boolean) => cy.layout({ name: 'fcose', fit: false, animate: false, randomize,
    nodeSeparation: 90, idealEdgeLength: 90, nodeRepulsion: 9000, packComponents: true, quality,
    numIter: Math.max(100, Math.min(2500, Math.round(6e5 / size))) } as cytoscape.LayoutOptions).run();
  const send = (rough: boolean) => {
    const points = new Map(cy.nodes().map((n) => [n.id(), { ...n.position() }]));
    if (points.size > 300 || edges.length > 3 * points.size) spread([...points.values()]);
    const grown = rough ? 1 : declutter([...points.values()], edges.flatMap(([a, b]) => { const [p, q] = [points.get(a), points.get(b)]; return p && q ? [[p, q] as const] : []; }));
    self.postMessage({ points, rough, grown } satisfies LayoutAnswer);
  };
  // The default quality starts with the draft too, so stopping there to show it costs next to nothing.
  const staged = !keep && !huge && size > LARGE;
  if (staged) { run('draft', true); send(true); }
  // The draft cannot start from where things are: fcose fails on that. arrangeSoon() asks for no such thing.
  run(huge ? 'draft' : 'default', huge || (!keep && !staged));
  send(false);
  cy.destroy();
};
