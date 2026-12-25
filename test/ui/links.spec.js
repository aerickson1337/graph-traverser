// Links: what comes after the # of the address says what to show.
import { expect, people, ui } from '../support/ui.js';
import { vertex } from '../support/stub.js';

const TEAMS = { name: 'All teams', start: ["g.V().hasLabel('team')"], gives: (graph) => graph.vertices.filter((v) => v.label === 'team').map((v) => v.id) };
const DAYS = { name: 'People', start: ["g.V().hasLabel('person')"], time: 'joined', ranges: ['1d', '7d'],
  gives: (graph, range) => graph.vertices.filter((v) => v.label === 'person').slice(0, range === '1d' ? 1 : 3).map((v) => v.id) };
const WHOLE = { name: 'Everything', whole: true };
const idOf = (graph, name) => graph.vertices.find((v) => v.props.some((p) => p.value.v === name)).id.v;

/** Goes to a link as if it was pasted into a new tab, or into this one. */
const visit = async (app, hash, { anew = true } = {}) => {
  const { origin } = new URL(app.page.url());
  if (anew) { await app.page.goto('about:blank'); await app.page.goto(`${origin}/${hash}`); await app.settled(); } else await app.page.evaluate((h) => { location.hash = h; }, hash);
};

ui('a link to an id shows that vertex with its neighbors, and the address keeps it until something else shows', people(), async (app, { graph }) => {
  const all = await app.names();
  await visit(app, `#id=${idOf(graph, 'Ada')}`);
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Core']);
  await expect(app.page.locator('#right h2')).toHaveText('Ada');
  expect(new URL(app.page.url()).hash).toBe(`#id=${idOf(graph, 'Ada')}`);
  await visit(app, `#id=${idOf(graph, 'Cy')}`, { anew: false });
  await expect(app.page.locator('#right h2')).toHaveText('Cy');
  await app.page.locator('#show-all').click();
  await expect.poll(() => new URL(app.page.url()).hash).toBe('');
  await expect.poll(() => app.names()).toEqual(all);
});

ui('a link finds what is not loaded, also next to a view', { ...people(), info: { views: [TEAMS, DAYS, WHOLE] } }, async (app, { graph }) => {
  await visit(app, `#id=${idOf(graph, 'Cy')}`);
  await expect(app.page.locator('#right h2')).toHaveText('Cy');
  await visit(app, '#view=People&range=7d');
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Cy']);
  await visit(app, '#view=All%20teams', { anew: false });
  await expect.poll(() => app.names()).toEqual(['Core']);
  await visit(app, '#view=People');
  await expect.poll(() => app.names()).toEqual(['Ada']);
});

ui('a link to a search shows what matches', people(), async (app) => {
  await visit(app, '#find=label:team');
  await expect.poll(() => app.names()).toEqual(['Core']);
});

ui('a link to what is not there says so, and shows the graph', people(), async (app) => {
  const all = await app.names();
  for (const [hash, text] of [['#id=nope', 'has that id'], ['#find=nope', 'nothing matches nope'], ['#view=nope', 'a view called nope']]) {
    await visit(app, hash);
    await expect(app.toasts).toContainText(text);
    await expect.poll(() => app.names()).toEqual(all);
  }
});

ui('Copy link gives a link to what is selected', { ...people(), vertices: [...people().vertices, vertex('a b&c', 'person', { name: 'Odd' })] }, async (app) => {
  await app.page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.copied = t; return Promise.resolve(); } } }); });
  await app.choose('Odd');
  await app.button('Copy link').click();
  await expect(app.toasts).toContainText('Copied a link to the vertex Odd');
  const link = await app.page.evaluate(() => window.copied);
  expect(link).toContain('#id=a%20b%26c');
  await visit(app, new URL(link).hash);
  await expect(app.page.locator('#right h2')).toHaveText('Odd');
  await visit(app, '#edge=10');
  await app.button('Copy link').click();
  await expect(app.toasts).toContainText('Copied a link to this edge, knows');
});
