import { App } from '../support/app.js';
import { TEAMS, expect, test } from '../support/e2e.js';

/** Presses Share, and returns the link. */
async function share(app) {
  await app.page.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => { window.copied = t; return Promise.resolve(); } } }); });
  await app.page.locator('#share').click();
  return app.page.evaluate(() => window.copied);
}

test('a link to a canvas shows the same in a browser that starts with it', async ({ app, main, gremlin, browser }) => {
  await gremlin(TEAMS);
  await app.open(main.address);
  await app.doubleClickOn('Cy');
  await app.clickOn('Ben');
  await app.page.keyboard.press('e');
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Core', 'Cy']);
  await app.settled();
  await app.clickOn('Core');
  await app.button('Hide').click();
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Cy']);
  const link = await share(app);
  const other = await browser.newPage(); // with no storage of its own
  await other.goto(link);
  const its = new App(other);
  await its.settled();
  await expect.poll(() => its.names()).toEqual(['Ada', 'Ben', 'Cy']);
  expect(other.url()).toBe(link);
  await other.close();
});

test('a link reaches what a page of a large graph does not load, by the type of its ids', async ({ app, another, gremlin }) => {
  await gremlin("h = g.addV('hub').property('name', 'hub').next(); (1..60).each { i -> g.addV('leaf').property('name', 'leaf ' + i).as('l').V(h.id()).addE('to').to('l').property('n', i).iterate() }");
  const small = await another('-limit', '20');
  await app.open(small.address);
  await app.choose('leaf 57');
  await app.doubleClickOn('leaf 57');
  await app.choose('leaf 58');
  await app.settled();
  const link = await share(app);
  expect(link).toMatch(/ids=(long|int|uuid|string)&id=/);
  const asked = [];
  app.page.on('request', (r) => { if (r.url().includes('/api/')) asked.push(new URL(r.url()).pathname); });
  await app.page.goto('about:blank');
  await app.page.goto(link);
  await expect.poll(() => app.names()).toEqual(['hub', 'leaf 57', 'leaf 58']);
  expect(asked, 'it does not look through the whole graph').not.toContain('/api/search');
});
