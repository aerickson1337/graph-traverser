// Moving around: what a double click and Back show, the panes, Export, and an empty graph.
import { expect, people, ui } from '../support/ui.js';

ui('selecting something opens the properties, even where they were folded', people(), async (app) => {
  await app.page.locator('#right-rail').click();
  await expect(app.panel).toBeHidden();
  await app.settled();
  await app.clickOn('Ben');
  await expect(app.panel).toBeVisible();
  await expect(app.title()).toHaveText('Ben');
});

ui('Export asks first, as Import does', people(), async (app) => {
  let downloads = 0;
  app.page.on('download', () => { downloads++; });
  await app.page.locator('#export').click();
  await expect(app.dialog).toContainText('all 4 vertices and 3 edges');
  await app.dialog.getByRole('button', { name: 'Cancel' }).click();
  await app.page.waitForTimeout(300);
  expect(downloads, 'nothing was downloaded').toBe(0);
  const file = app.page.waitForEvent('download');
  await app.page.locator('#export').click();
  await app.dialog.getByRole('button', { name: 'Export' }).click();
  expect((await file).suggestedFilename()).toMatch(/\.json$/);
});

ui('an empty graph offers, in the schema view, to fill it', people(), async (app, { graph }) => {
  graph.vertices.length = 0;
  graph.edges.length = 0;
  await expect.poll(() => app.page.evaluate(() => document.querySelectorAll('#canvas').length && document.querySelector('#canvas')._cyreg.cy.nodes().length)).toBe(0);
  await app.view('schema');
  await expect(app.page.locator('#view-schema h2')).toHaveText('The graph is empty');
  await app.page.getByRole('button', { name: 'Generate test data…' }).click();
  await expect(app.dialog).toContainText('Drop a schema file here, or paste its JSON');
});

ui('a double click shows only that vertex and its neighbors, and Back goes back', people(), async (app) => {
  const back = app.page.locator('#back');
  await expect(back).toBeDisabled();
  await app.doubleClickOn('Ada');
  expect(await app.names()).toEqual(['Ada', 'Ben', 'Core']);
  await app.doubleClickOn('Ben');
  expect(await app.names(), 'Core, a neighbor of Ada only, is gone').toEqual(['Ada', 'Ben', 'Cy']);
  await back.click();
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Core']);
  await app.page.keyboard.press('b');
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Core', 'Cy']);
  await expect(back).toBeDisabled();
  await expect(app.page.locator('#show-all'), 'all is shown').toBeDisabled();
});
