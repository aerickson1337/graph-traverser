// The table view: its own labels, columns, export, and the search.
import { readFileSync } from 'node:fs';
import { expect, people, ui } from '../support/ui.js';

const labels = (app) => app.page.locator('#view-table .table-labels button');
const rows = (app) => app.page.locator('#view-table tbody tr');
const heads = (app) => app.page.locator('#view-table th').allInnerTexts();

ui('the labels are listed on the left, and a new vertex starts with the one listed', people(), async (app) => {
  await app.view('table');
  await expect(labels(app)).toHaveText([/person\s*3/, /team\s*1/, /knows\s*2/, /member_of\s*1/]);
  await labels(app).filter({ hasText: 'team' }).click();
  await expect(rows(app)).toHaveText([/Core/]);
  await app.page.getByRole('button', { name: 'New team' }).click();
  await expect(app.panel).toBeVisible();
  await expect(app.panel.getByLabel('Label')).toHaveValue('team');
});

ui('edges show their ends by caption, and columns can be hidden and shown', people(), async (app) => {
  await app.view('table');
  expect(await heads(app)).toEqual(['id', 'bio', 'name', 'salad']);
  await app.page.getByRole('button', { name: 'Columns' }).click();
  await app.page.getByRole('checkbox', { name: 'bio' }).uncheck();
  await app.page.getByRole('checkbox', { name: 'edges out' }).check();
  expect(await heads(app)).toEqual(['id', 'name', 'salad', 'edges out']);
  await expect(rows(app).filter({ hasText: 'Ada' }), 'Ada knows Ben and is a member of Core').toContainText(/2$/);
  await app.page.reload();
  await app.view('table');
  expect(await heads(app), 'remembered').toEqual(['id', 'name', 'salad', 'edges out']);
  await labels(app).filter({ hasText: 'knows' }).click();
  expect(await heads(app)).toEqual(['id', 'from → to', 'since']);
  await expect(rows(app)).toHaveText([/Ada → Ben\s*spring/, /Ben → Cy/]);
});

ui('a vertex picked in the search is listed and selected in the table', people(), async (app) => {
  await app.view('table');
  await labels(app).filter({ hasText: 'knows' }).click();
  await app.page.locator('#search').fill('Core');
  await app.page.locator('#hits li', { hasText: 'Core' }).first().click();
  await expect(app.page.locator('#view-table h2')).toHaveText('team');
  await expect(rows(app).filter({ hasText: 'Core' })).toHaveClass('on');
  await expect(app.title()).toHaveText('Core');
  expect(await app.page.evaluate(() => document.querySelector('#tabs [aria-current]').dataset.view), 'the view stays the table').toBe('table');
});

ui('"List all" filters the table, and the labels say how many match', people(), async (app) => {
  await app.view('table');
  await app.page.locator('#search').fill('salad:');
  await app.page.keyboard.press('Shift+Enter');
  await expect(app.page.locator('#table-filter')).toHaveValue('salad:');
  await expect(rows(app)).toHaveText([/Ada/]);
  await expect(labels(app).filter({ hasText: 'person' })).toContainText('1 of 3');
  await expect(labels(app).filter({ hasText: 'team' })).toBeDisabled();
});

ui('the rows and columns shown can be downloaded as CSV', people(), async (app) => {
  await app.view('table');
  await app.page.locator('#table-filter').fill('name:');
  const [file] = await Promise.all([app.page.waitForEvent('download'), app.page.getByRole('button', { name: 'Export CSV' }).click()]);
  expect(file.suggestedFilename()).toBe('person.csv');
  const text = readFileSync(await file.path(), 'utf8');
  expect(text.split('\r\n')[0]).toBe('id,bio,name,salad');
  expect(text).toContain('2,,Ben,');
  expect(text.split('\r\n')).toHaveLength(5); // the head, 3 rows, and the end of the last line
});
