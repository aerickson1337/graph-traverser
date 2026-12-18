// Watching a graph live, on the real server, which holds each request until the graph changes.
import { expect, TEAMS, test } from '../support/e2e.js';

test('a quiet graph that is watched has no gaps in its history', async ({ app, main, gremlin }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.page.locator('#history-toggle').click();
  // The server holds a request for up to 25 s; one held that long was watched all along.
  await app.page.waitForTimeout(30_000);
  await expect(app.page.locator('#timeline .gap')).toHaveCount(0);
  // A change in that time still shows up at once.
  await gremlin("g.addV('person').property('name', 'Dee').iterate()");
  await expect.poll(() => app.names()).toContain('Dee');
  await expect(app.page.locator('#timeline .gap')).toHaveCount(0);
});
