// Works out where everything goes, away from the page, which stays usable.
import cytoscape from 'cytoscape';
import fcose from 'cytoscape-fcose';
import layoutBase from 'layout-base';
import { declutter, spread } from './declutter.ts';
import type { LayoutAnswer, LayoutRequest } from './layout.ts';

cytoscape.use(fcose);

// The layout does at least five rounds for each vertex, no matter what numIter
// says. With a thousand of them that takes most of a minute.
// eslint-disable-next-line @typescript-eslint/unbound-method -- called with its own this, below
const { initSpringEmbedder } = layoutBase.FDLayout.prototype;
layoutBase.FDLayout.prototype.initSpringEmbedder = function init(...args) {
  initSpringEmbedder.apply(this, args);
  this.maxIterations = layoutBase.FDLayoutConstants.MAX_ITERATIONS;
};

self.onmessage = ({ data: { nodes, edges, keep } }: MessageEvent<LayoutRequest>) => {
  const size = nodes.length + edges.length;
  const cy = cytoscape({ headless: true, styleEnabled: true, layout: { name: 'preset' },
    style: [{ selector: 'node', style: { width: 'data(w)', height: 'data(h)' } }],
    elements: [...nodes.map((n) => ({ data: { id: n.id, w: n.w, h: n.h }, position: { x: n.x, y: n.y } })),
      ...edges.map(([source, target], i) => ({ data: { id: `edge ${i}`, source, target } }))] });
  cy.layout({ name: 'fcose', fit: false, animate: false, randomize: !keep, nodeSeparation: 90, idealEdgeLength: 90, nodeRepulsion: 9000,
    packComponents: true, quality: size > 10000 ? 'draft' : 'default', numIter: Math.max(100, Math.min(2500, Math.round(6e5 / size))) } as cytoscape.LayoutOptions).run();
  const points = new Map(cy.nodes().map((n) => [n.id(), { ...n.position() }]));
  cy.destroy();
  if (points.size > 300 || edges.length > 3 * points.size) spread([...points.values()]);
  declutter([...points.values()], edges.flatMap(([a, b]) => { const [p, q] = [points.get(a), points.get(b)]; return p && q ? [[p, q] as const] : []; }));
  self.postMessage({ points } satisfies LayoutAnswer);
};
