// A graph that is larger than the limit, so only a part of it is loaded.
import { expect, star, ui } from '../support/ui.js';
import { edge, vertex } from '../support/stub.js';

const note = (app) => app.page.locator('#canvas-note');

ui('no vertex is behind the note', star(60, { limit: 40 }), async (app) => {
  const [canvas, box] = [await app.page.locator('#canvas').boundingBox(), await note(app).boundingBox()];
  const clear = async () => (await app.nodes()).every((n) => n.y > box.y + box.height - canvas.y && n.y < canvas.height);
  expect(await clear(), 'as it opens').toBe(true);
  await app.zoom(3);
  await app.fit();
  expect(await clear(), 'after Fit').toBe(true);
});

/** Most is outside the limit, and only what is outside has a status. */
const parcels = { vertices: [vertex(1, 'shop', { name: 'Corner' }), vertex(2, 'parcel', { name: 'P1', Status: 'packed' }), vertex(3, 'parcel', { name: 'P2', Status: 'sent' }), vertex(4, 'memo', { name: 'M', text: 'at 10:30' })],
  edges: [edge(9, 1, 'sends', 2)], limit: 1 };

ui('a search finds a property that nothing loaded has', parcels, async (app) => {
  await app.find('status:pack');
  await expect(app.hits.getByRole('option')).toHaveText(/P1.*Status: packed/);
  await app.find('status:sent');
  await expect(app.hits.getByRole('option')).toHaveText(/P2.*Status: sent/);
  await app.find('10:30'); // no property is called 10, so it is text
  await expect(app.hits.getByRole('option')).toHaveText(/M.*text: at 10:30/);
});

ui('all matches of a property that nothing loaded has can be shown', parcels, async (app) => {
  await app.find('STATUS:');
  await expect(app.hits.getByRole('option')).toHaveCount(2);
  await app.page.keyboard.press('Shift+Enter');
  await expect.poll(() => app.names()).toEqual(['P1', 'P2']);
});
