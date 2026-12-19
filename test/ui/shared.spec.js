// Viewers for others to use, with less of a console. That settings stay apart for
// several at one address is in test/unit/model.test.ts.
import { expect, people, ui } from '../support/ui.js';

ui('a viewer without a console offers none, but still lets you edit', { ...people(), info: { console: 'off' } }, async (app) => {
  await expect(app.page.locator('#console-toggle')).toBeHidden();
  await app.page.keyboard.press('`');
  await expect(app.page.locator('#console')).toBeHidden();
  await expect(app.page.locator('.help')).toContainText('New vertex');
  await expect(app.page.locator('.help')).not.toContainText('console');
});

ui('a console for traversals only says so, and the corner names the graph', { ...people(), info: { console: 'traversals', source: 'northwind' } }, async (app) => {
  await app.page.keyboard.press('`');
  await expect(app.page.locator('#results')).toContainText('traversals only');
  await expect(app.page.locator('#conn')).toContainText('northwind');
});

ui('without -caption, a vertex shows its label', { ...people(), info: { caption: { keys: [], byLabel: {} } } }, async (app) => {
  expect(await app.names()).toEqual(['person', 'person', 'person', 'team']);
  await app.page.getByLabel('Caption for person').selectOption('name');
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Cy', 'team']);
});

ui('someone who may edit but not import or generate sees neither', { ...people(), info: { import: false, generate: false } }, async (app) => {
  await expect(app.page.locator('#import')).toBeHidden();
  await app.clickOn('Ada');
  expect(await app.actions()).toContain('Delete');
  await app.view('schema');
  await expect(app.page.getByRole('button', { name: 'Export schema' })).toBeVisible();
  await expect(app.page.getByRole('button', { name: 'Generate test data…' })).toBeHidden();
});

ui('an empty graph says so, without buttons, to someone who may not import or generate', { ...people(), info: { import: false, generate: false } }, async (app, { graph }) => {
  graph.vertices.length = 0;
  graph.edges.length = 0;
  await app.view('schema');
  await expect(app.page.locator('#view-schema .empty-graph')).toContainText('importing and test data are not open to you here');
  await expect(app.page.locator('#view-schema .empty-graph button')).toHaveCount(0);
});
