// How soon the graph is there to look at, and that it is as it was left.
import { expect, people, shop, star, ui } from '../support/ui.js';
import { edge, vertex } from '../support/stub.js';

const rounded = (n) => Math.round(n) + 0; // + 0 makes 0 of -0, which toEqual tells apart
const places = async (app) => Object.fromEntries((await app.nodes()).map((n) => [n.name, { x: rounded(n.at.x), y: rounded(n.at.y) }]));
/** Counts the layouts that the page asks for from now on, also after a reload. */
const countLayouts = (page) => page.addInitScript(() => {
  window.layouts = 0;
  const { postMessage } = Worker.prototype;
  Worker.prototype.postMessage = function count(...args) { window.layouts++; return postMessage.apply(this, args); };
});
const layouts = (page) => page.evaluate(() => window.layouts);

ui('a reload shows the graph as it was left, without a layout', people(), async (app) => {
  await countLayouts(app.page);
  const [x, y] = await app.spot('Cy');
  await app.page.mouse.move(x, y);
  await app.page.mouse.down();
  await app.page.mouse.move(x + 60, y + 25, { steps: 5 });
  await app.page.mouse.up();
  const left = await places(app);
  await app.page.waitForTimeout(500); // places are kept once things are quiet
  await app.page.reload();
  await app.settled();
  expect(await places(app)).toEqual(left);
  expect(await layouts(app.page)).toBe(0);
  await app.clickOn('Ben'); // what is on screen can be used
  await expect(app.title()).toHaveText('Ben');
});

ui('a vertex that is new since the last visit gets a place near its neighbor', star(40), async (app, server) => {
  await countLayouts(app.page);
  const left = await places(app);
  await app.page.goto('about:blank');
  const { vertices, edges } = server.graph;
  vertices.push({ ...vertices[0], id: { t: 'int', v: '999' }, props: [{ key: 'name', value: { t: 'string', v: 'late' } }] });
  edges.push({ ...edges[0], id: { t: 'int', v: '9999' }, out: { t: 'int', v: '999' }, in: vertices[4].id });
  await app.open(`http://gt.test:${server.port}`);
  const { late, ...rest } = await places(app);
  expect(rest).toEqual(left);
  expect(Math.hypot(late.x - left.n5.x, late.y - left.n5.y)).toBeLessThan(400);
  expect(await layouts(app.page)).toBe(0);
});

ui('a large graph can be used before its layout is finished, and stays where one looks', { ...shop(), open: false }, async (app, server) => {
  await app.page.goto(`http://gt.test:${server.port}`);
  const busy = app.page.locator('#busy');
  await expect(busy).toHaveText('Tidying up…', { timeout: 20_000 });
  await expect(app.page.locator('#canvas')).not.toHaveClass(/blank|waiting/);
  const rough = await places(app);
  // Someone looks closer at one vertex, which stays under the pointer.
  await app.page.evaluate(() => { const { cy } = document.querySelector('#canvas')._cyreg; cy.getElementById('v:int:50').select(); cy.zoom({ level: 1, position: cy.getElementById('v:int:50').position() }); });
  const before = await app.spot('n50');
  await app.settled();
  expect(await places(app), 'the better places came').not.toEqual(rough);
  const after = await app.spot('n50');
  expect(Math.hypot(after[0] - before[0], after[1] - before[1])).toBeLessThan(2);
});

ui('dragging a vertex ends the layout under way', { ...shop(), open: false }, async (app, server) => {
  await app.page.goto(`http://gt.test:${server.port}`);
  await expect(app.page.locator('#busy')).toHaveText('Tidying up…', { timeout: 20_000 });
  const [x, y] = await app.spot('n1');
  await app.page.mouse.move(x, y);
  await app.page.mouse.down();
  await app.page.mouse.move(x + 80, y + 40, { steps: 4 });
  await app.page.mouse.up();
  await expect(app.page.locator('#busy')).toBeHidden();
  const left = await places(app);
  await app.page.waitForTimeout(4000); // longer than the layout would have taken
  expect(await places(app)).toEqual(left);
});

ui('a rough layout that was cut short is not kept for the next visit', { ...shop(), open: false }, async (app, server) => {
  await countLayouts(app.page);
  await app.page.goto(`http://gt.test:${server.port}`);
  await expect(app.page.locator('#busy')).toHaveText('Tidying up…', { timeout: 20_000 });
  await app.page.evaluate(() => { document.querySelector('#canvas')._cyreg.cy.getElementById('v:int:200').select(); });
  await app.button('Focus').click(); // only it and its neighbors
  await expect.poll(async () => (await app.names()).length).toBeLessThan(10);
  await app.settled();
  await app.page.locator('#back').click();
  await expect.poll(async () => (await app.names()).length).toBe(1800);
  await app.page.waitForTimeout(500); // when places would be kept
  await app.page.reload();
  await expect(app.page.locator('#canvas')).not.toHaveClass(/blank/, { timeout: 20_000 });
  expect(await layouts(app.page), 'a layout was needed').toBe(1);
});

/** A shop with so many edges that only the rough layout is made. */
function warehouse() {
  const { vertices, edges } = shop();
  for (let i = 0; i < 600; i++) edges.push(edge(20_000 + i, 200 + i, 'next', 201 + i));
  return { vertices, edges };
}
const autoArrange = (page) => page.addInitScript(() => localStorage.setItem('gt.prefs', JSON.stringify({ autoArrange: true })));

/** Packages that a lot depends on, and projects that come and go, each with what it needs. */
const project = (n) => ({ vertex: vertex(1000 + n, 'project', { name: `project ${n}` }), edges: [1, 3, 5].map((step, i) => edge(5000 + 10 * n + i, 1000 + n, 'needs', (n * step + 5 * i) % 14)) });
const start = Array.from({ length: 45 }, (_, n) => project(n));
const registry = { vertices: [...Array.from({ length: 14 }, (_, n) => vertex(n, 'package', { name: `package ${n}` })), ...start.map((p) => p.vertex)], edges: start.flatMap((p) => p.edges) };

ui('auto-arrange does not make the graph larger each time', { ...registry, open: false }, async (app, server) => {
  await autoArrange(app.page);
  await app.page.addInitScript(() => { // counts the layouts that are done
    window.arranged = 0;
    const { postMessage } = Worker.prototype;
    Worker.prototype.postMessage = function count(...args) { this.addEventListener('message', ({ data }) => { if (!data.rough) window.arranged++; }, { once: true }); return postMessage.apply(this, args); };
  });
  await app.open(`http://gt.test:${server.port}`);
  /** Does something that arranges the graph, and waits until all is in its place: on the way there, the graph is smaller. */
  const arranged = async (act) => {
    const before = await app.page.evaluate(() => window.arranged);
    await act();
    await expect.poll(() => app.page.evaluate(() => window.arranged)).toBeGreaterThan(before);
    await app.settled();
  };
  const across = () => app.page.evaluate(() => { const b = document.querySelector('#canvas')._cyreg.cy.nodes().boundingBox({ includeLabels: false }); return Math.hypot(b.w, b.h); });
  for (let round = 0; round < 8; round++) {
    const { graph } = server;
    for (let n = 45 + 3 * round; n < 48 + 3 * round; n++) {
      const [old, late] = [String(1000 + n - 45), project(n)];
      graph.vertices = [...graph.vertices.filter((v) => v.id.v !== old), late.vertex];
      graph.edges = [...graph.edges.filter((e) => e.out.v !== old), ...late.edges];
    }
    if (round === 4) { // what it knew is not lost with the page
      await app.page.waitForTimeout(500); // places are kept once things are quiet
      await app.page.reload();
      await app.settled();
    } else await arranged(() => app.page.keyboard.press('r'));
    expect(await app.names()).toContain(`project ${47 + 3 * round}`);
  }
  const kept = await across();
  await arranged(() => app.page.locator('#relayout').click());
  expect(kept / await across()).toBeLessThan(1.7);
});

ui('with auto-arrange on, Focus lays out once and keeps its vertex on screen, and Back works on a huge graph', { ...warehouse(), open: false }, async (app, server) => {
  await countLayouts(app.page);
  await autoArrange(app.page);
  await app.open(`http://gt.test:${server.port}`);
  await app.choose('n300');
  const whole = await places(app);
  const before = await layouts(app.page);
  // Every frame from the click on: is the vertex on screen?
  await app.page.evaluate(() => {
    window.lost = 0;
    const { cy } = document.querySelector('#canvas')._cyreg;
    const look = () => { const p = cy.getElementById('v:int:300').renderedPosition(); if (p.x < 0 || p.y < 0 || p.x > cy.width() || p.y > cy.height()) window.lost++; requestAnimationFrame(look); };
    look();
  });
  await app.button('Focus').click();
  await expect.poll(async () => (await app.names()).length).toBeLessThan(15);
  await app.settled();
  await app.page.waitForTimeout(600); // a second layout would have come by now
  expect(await layouts(app.page) - before).toBe(1);
  expect(await app.page.evaluate(() => window.lost)).toBe(0);
  await app.page.locator('#back').click();
  await expect.poll(async () => (await app.names()).length).toBe(1800);
  await app.settled();
  await app.page.waitForTimeout(600);
  expect(await places(app), 'all is where it was').toEqual(whole);
  await expect(app.toasts).toHaveText('');
});

ui('Fit in the middle of a move shows where things end up', people(), async (app) => {
  await app.page.locator('#relayout').click();
  await expect.poll(() => app.page.evaluate(() => document.querySelector('#canvas')._cyreg.cy.nodes().is(':animated')), { intervals: [5] }).toBe(true);
  await app.page.keyboard.press('f');
  await app.settled();
  const box = await app.page.locator('#canvas').boundingBox();
  const at = await app.nodes();
  const middle = (k) => (Math.min(...at.map((n) => n[k])) + Math.max(...at.map((n) => n[k]))) / 2;
  expect(Math.abs(middle('x') - box.width / 2)).toBeLessThan(3);
  expect(Math.abs(middle('y') - box.height / 2)).toBeLessThan(3);
});
