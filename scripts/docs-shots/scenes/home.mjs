// The clip of the home page's hero: TinkerPop's modern graph in the viewer, as
// another program writes to it. The hero first shows the graph as Gremlin prints
// it, then draws it where the clip has its vertices, then plays the clip. So this
// scene also writes hero.json: the size of the clip, each vertex's place, colour
// and shape in its first frame, the edges, and the console's lines.
import { writeFileSync } from 'node:fs';
import { CLIPS, beat, gremlin, resetModern } from '../lib.mjs';

const SIZE = { width: 960, height: 1000 };

/** The modern graph as the Gremlin Console prints it. */
async function consoleLines() {
  const vertices = await gremlin('modern', "g.V().order().by(id).project('id', 'label', 'props').by(id).by(label).by(valueMap())");
  const edges = await gremlin('modern', "g.E().order().by(id).project('id', 'label', 'out', 'in').by(id).by(label).by(outV().id()).by(inV().id())");
  const plain = (v) => (v.t === 'list' ? v.v.map(plain) : v.t === 'map' ? Object.fromEntries(v.v.map(([k, x]) => [plain(k), plain(x)])) : v.v);
  const lines = [{ text: 'gremlin> g.V().valueMap(true)', prompt: true }];
  for (const row of vertices.map(plain)) {
    const { name, ...rest } = row.props;
    const more = Object.entries(rest).map(([k, x]) => `, ${k}:[${x.join(', ')}]`).join('');
    lines.push({ before: `==>[id:${row.id}, label:${row.label}, name:[`, token: name[0], after: `]${more}]`, vertex: `v:long:${row.id}` });
  }
  lines.push({ text: 'gremlin> g.E()', prompt: true });
  for (const e of edges.map(plain)) lines.push({ text: `==>e[${e.id}][${e.out}-${e.label}->${e.in}]` });
  return lines;
}

const hero = {
  name: 'hero',
  themes: ['dark'],
  async run(s) {
    await resetModern();
    const app = await s.open('modern', { video: true, viewport: SIZE });
    // Room for the graph: both side panes folded, and only the History below it.
    await app.page.evaluate(() => { for (const id of ['left-rail', 'right-rail']) document.getElementById(id).click(); });
    const toggle = app.page.locator('#history-toggle');
    if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
    if (await app.page.locator('#console-toggle').getAttribute('aria-expanded') === 'true') await app.page.locator('#console-toggle').click();
    await app.page.locator('#relayout').click();
    await app.settled();
    await app.fit();
    await app.page.waitForTimeout(2500); // the note "ready" goes
    const graph = await app.page.evaluate(() => {
      const el = document.querySelector('#canvas');
      const box = el.getBoundingClientRect();
      const cy = el._cyreg.cy;
      return {
        nodes: cy.nodes().map((n) => ({
          id: n.id(), name: n.data('text'), x: box.left + n.renderedPosition().x, y: box.top + n.renderedPosition().y,
          size: n.renderedWidth(), color: n.style('background-color'), shape: n.style('shape'),
        })),
        edges: cy.edges().map((e) => ({ from: e.source().id(), to: e.target().id() })),
      };
    });
    writeFileSync(`${CLIPS}/hero.json`, `${JSON.stringify({ ...SIZE, ...graph, lines: await consoleLines() }, null, 1)}\n`);
    s.written.push(`${CLIPS}/hero.json`);

    const rec = await s.record(app);
    await beat(app, 1500);
    await gremlin('modern', "g.V().has('name', 'josh').property('age', 33)");
    await beat(app, 2800);
    await gremlin('modern', "g.addV('person').property('name', 'grace').property('age', 41).as('g').V().has('name', 'lop').addE('created').from('g').property('weight', 0.7)");
    await beat(app, 3200);
    await gremlin('modern', "g.V().has('name', 'peter').property('age', 36)");
    await beat(app, 2600);
    await gremlin('modern', "g.V().has('name', 'vadas').drop()");
    await beat(app, 3800);
    await s.clip(app, 'hero', rec, { themed: false });
    await resetModern();
  },
};

export default [hero];
