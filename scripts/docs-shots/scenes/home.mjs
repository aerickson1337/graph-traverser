// The clip of the home page's hero: TinkerPop's modern graph in the viewer, as
// another program writes to it. The hero first shows the graph as Gremlin prints
// it, then draws it where the clip has its vertices, then plays the clip. So this
// scene also writes hero-THEME.json: the size of the clip, each vertex's place, colour
// and shape in its first frame, the edges, the console's lines, and the captions
// with their times in the clip.
import { writeFileSync } from 'node:fs';
import { CLIPS, beat, gremlin, resetModern, seen } from '../lib.mjs';

const SIZE = { width: 960, height: 1000 };
// Where each vertex goes: a layout is another one each time, and the two themes should
// show the same, as a reader can switch in the middle of the clip.
const PLACES = { marko: [419, 342], vadas: [426, 184], lop: [283, 302], josh: [315, 460], ripple: [460, 469], peter: [282, 141] };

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

/**
 * Another program writes to the modern graph, four times, and the viewer shows
 * it: each caption starts when its change is in the history.
 */
export async function liveChanges(app, rec) {
  rec.say('Another program writes to this graph. Nobody touches the viewer.');
  await beat(app, 2600);
  await gremlin('modern', "g.V().has('name', 'josh').property('age', 33)");
  await seen(app, 1);
  rec.say("josh's age changes, so he glows blue. The History lists 32 → 33.");
  await beat(app, 4200);
  await gremlin('modern', "g.addV('person').property('name', 'grace').property('age', 41).as('g').V().has('name', 'lop').addE('created').from('g').property('weight', 0.7)");
  await seen(app, 3);
  rec.say('grace is added, with an edge to lop. New things glow green.');
  await beat(app, 4400);
  await gremlin('modern', "g.V().has('name', 'peter').property('age', 36)");
  await seen(app, 4);
  rec.say("peter's age changes too: 35 → 36.");
  await beat(app, 3600);
  await gremlin('modern', "g.V().has('name', 'vadas').drop()");
  await seen(app, 5);
  rec.say('vadas is removed, with his edge. The History keeps what he was.');
  await beat(app, 4200);
  rec.say('Every change, with the old and the new value, as it happens.');
  await beat(app, 3400);
}

const hero = {
  name: 'hero',
  async run(s) {
    await resetModern();
    const app = await s.open('modern', { video: true, viewport: SIZE });
    // Room for the graph: both side panes folded, and only the History below it.
    await app.page.evaluate(() => { for (const id of ['left-rail', 'right-rail']) document.getElementById(id).click(); });
    const toggle = app.page.locator('#history-toggle');
    if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
    if (await app.page.locator('#console-toggle').getAttribute('aria-expanded') === 'true') await app.page.locator('#console-toggle').click();
    await app.page.evaluate((places) => {
      const { cy } = document.querySelector('#canvas')._cyreg;
      cy.nodes().forEach((n) => { const [x, y] = places[n.data('text')]; n.position({ x, y }); });
    }, PLACES);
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
    const lines = await consoleLines();

    const rec = await s.record(app);
    await liveChanges(app, rec);
    const cues = await s.clip(app, 'hero', rec);
    const file = `${CLIPS}/hero-${s.theme}.json`; // each recording has its own places, colours and times
    writeFileSync(file, `${JSON.stringify({ ...SIZE, ...graph, lines, cues }, null, 1)}\n`);
    s.written.push(file);
    await resetModern();
  },
};

export default [hero];
