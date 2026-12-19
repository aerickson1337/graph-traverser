// The pictures of the how-to guides on exploring: search, neighbours, a busy
// graph, a graph above the limit, the table and the schema.
import { expect } from '@playwright/test';

const find = {
  name: 'find',
  async run(s) {
    const app = await s.open('northwind');
    await app.find('unitPrice:>50');
    await app.hits.getByRole('option').first().waitFor();
    await s.snapSearch(app, 'find-compare');
    await app.find('country:=Germany');
    await app.hits.getByRole('option').first().waitFor();
    await app.page.keyboard.press('Shift+Enter');
    await app.page.waitForTimeout(600);
    await app.settled();
    await s.snap(app, 'find-show-all');
    await app.find('discontinued:=true');
    await app.hits.getByRole('option').first().waitFor();
    await app.hits.getByRole('button', { name: 'Save this search' }).dispatchEvent('mousedown');
    await app.find('unitsInStock:<5');
    await app.hits.getByRole('option').first().waitFor();
    await app.hits.getByRole('button', { name: 'Save this search' }).dispatchEvent('mousedown');
    await app.page.keyboard.press('Escape');
    await s.snap(app, 'find-saved', { of: '#left', until: '#left .saved' });
  },
};

const neighborhood = {
  name: 'neighborhood',
  async run(s) {
    const app = await s.open('northwind');
    await app.choose('Chai');
    await app.button('Focus').click();
    await app.settled();
    await app.fit();
    await app.page.keyboard.down('Shift');
    const box = await app.page.locator('#canvas').boundingBox();
    await app.page.mouse.move(box.x + box.width * 0.5, box.y + 60);
    await app.page.mouse.down();
    await app.page.mouse.move(box.x + box.width - 20, box.y + box.height - 20, { steps: 8 });
    await app.page.mouse.up();
    await app.page.keyboard.up('Shift');
    await app.page.waitForTimeout(400);
    await s.snap(app, 'neighborhood-several');
  },
};

const readable = {
  name: 'readable',
  async run(s) {
    const app = await s.open('northwind');
    await app.choose('Alfreds Futterkiste');
    await app.button('Focus').click();
    await app.settled();
    await app.sidebar.getByLabel('Caption for order').selectOption('orderDate');
    await app.fit();
    await s.snap(app, 'readable-caption');
    await app.page.locator('#show-all').click();
    await app.settled();
    await app.sidebar.locator('select').last().selectOption('none');
    await app.sidebar.getByLabel('Hide unconnected').check();
    await app.sidebar.getByLabel('order').first().uncheck();
    await app.sidebar.getByLabel('customer').first().uncheck();
    await app.settled();
    await app.page.locator('#relayout').click();
    await app.page.waitForTimeout(800);
    await app.settled();
    await s.snap(app, 'readable-tidy');
  },
};

const large = {
  name: 'large',
  async run(s) {
    const app = await s.open('air');
    await app.page.waitForTimeout(800);
    await s.snap(app, 'large-partial');
    await app.find('code:=LHR');
    await app.hits.getByRole('option').first().waitFor();
    await app.page.keyboard.press('Enter');
    await app.page.waitForTimeout(800);
    await app.settled();
    await app.button('Focus').click();
    await app.page.waitForTimeout(1500);
    await app.settled();
    await s.snap(app, 'large-focus');
  },
};

const table = {
  name: 'table',
  async run(s) {
    const app = await s.open('northwind');
    await app.view('table');
    await app.page.locator('#view-table .table-labels button', { hasText: 'order' }).first().click();
    await app.page.locator('#table-filter').fill('shipCountry:=Germany freight:>100');
    await app.page.locator('#view-table').getByRole('button', { name: 'Columns' }).click();
    await s.snap(app, 'table-filter');
  },
};

const schema = {
  name: 'schema',
  async run(s) {
    const app = await s.open('northwind');
    await app.view('schema');
    await app.page.locator('#schema-map').waitFor();
    await app.page.waitForTimeout(1500);
    await s.snap(app, 'schema-northwind');
    await app.page.locator('#schema-pane').getByRole('button', { name: /^product/ }).first().click();
    await expect(app.page.locator('#schema-pane')).toContainText('Vertex label');
    await app.page.waitForTimeout(600);
    await s.snap(app, 'schema-label', { of: '#schema-pane', fit: true });
  },
};

export default [find, neighborhood, readable, large, table, schema];
