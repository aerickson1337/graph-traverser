// The libraries that come without types of their own, as far as they are used here.

declare module 'cytoscape-fcose' {
  const fcose: cytoscape.Ext;
  export default fcose;
}

declare module 'layout-base' {
  const layoutBase: {
    FDLayout: { prototype: { initSpringEmbedder(this: { maxIterations: number }, ...args: unknown[]): void } };
    FDLayoutConstants: { MAX_ITERATIONS: number };
  };
  export default layoutBase;
}
