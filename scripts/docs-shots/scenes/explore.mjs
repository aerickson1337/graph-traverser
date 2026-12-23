// The pictures of the how-to guides on exploring: search, neighbours, a busy
// graph, a graph above the limit, the table and the schema.
import { expect as base } from '@playwright/test';

const expect = base.configure({ timeout: 30_000 }); // a large graph takes a while to arrange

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

/** The view builder, and the tutorial on large graphs, step by step with what it says one sees. */
const views = {
  name: 'views',
  async run(s) {
    const shop = await s.open('northwind');
    const form = shop.page.locator('#builder');
    const pick = (row, name) => row.getByRole('button', { name }).click();
    await shop.view('views');
    await form.getByLabel('Label').selectOption('Vorder');
    await expect(form.getByLabel('Property that says when')).toContainText('orderDate');
    await form.getByLabel('Property that says when').selectOption('orderDate');
    await pick(form, /^contains/);
    await pick(form, /^placed/);
    await form.getByRole('textbox', { name: 'Name' }).fill('Recent orders');
    await form.getByRole('textbox', { name: 'Name' }).blur();
    await s.snap(shop, 'views-form', { of: '#view-views', until: '#builder .foot' });

    const app = await s.open('air');
    const { page } = app;
    const maker = page.locator('#builder');
    const bar = page.locator('#viewbar');
    await expect(page.locator('#canvas-note')).toContainText('larger than the limit of 2,000');
    await app.view('views');
    await maker.getByLabel('Label').selectOption('Vairport');
    await maker.getByLabel('Only where').selectOption('country');
    await maker.getByLabel('Value of country').selectOption('NZ');
    await expect(maker.getByRole('textbox', { name: 'Name' })).toHaveValue('airport, NZ');
    await pick(maker, /^route/);
    await pick(maker, 'Preview');
    await expect(maker).toContainText('73 vertices and 1,090 edges');
    await maker.getByRole('textbox', { name: 'Name' }).fill('New Zealand');
    await pick(maker, 'Save and open');
    await expect(bar).toContainText('73 vertices');
    await expect(page.locator('#canvas-note')).toBeHidden();
    await app.settled();
    await app.fit();
    await s.snap(app, 'views-nz');
    await app.choose('code:=LHR');
    await expect.poll(async () => (await app.names()).length).toBe(74);
    await app.settled();
    await app.choose('Auckland');
    await app.button('Focus').click();
    await expect.poll(async () => (await app.names()).length).toBeLessThan(73);
    await app.settled();
    await page.locator('#show-all').click();
    await app.settled();
    await expect.poll(async () => (await app.names()).length).toBe(73);
    await app.view('views');
    await expect(maker.getByLabel('Value of country')).toHaveValue('NZ');
    await s.snap(app, 'views-about');
    for (const [edges, count] of [['None', 25], [/^route/, 73]]) {
      await app.view('views');
      await pick(maker, edges);
      await pick(maker, 'Save and open');
      await expect(bar).toContainText(`${count} vertices`);
      await app.settled();
    }
    await page.reload();
    await app.settled();
    await expect(bar).toContainText('73 vertices');
    await page.locator('#open-view').selectOption('Whole graph');
    await expect(page.locator('#canvas-note')).toContainText('larger than the limit of 2,000');
  },
};

export default [find, neighborhood, readable, large, views, table, schema];
