// The pictures of the how-to guides on editing, watching and the console.
import { expect } from '@playwright/test';
import { gremlin, resetModern } from '../lib.mjs';

const properties = {
  name: 'properties',
  async run(s) {
    await resetModern();
    const app = await s.open('modern');
    await app.clickOn('josh');
    await app.addProp('languages', '["go", "java"]', 'list');
    await app.addProp('nickname', 'jj');
    await app.addProp('nickname', 'joshua');
    await app.addProp('born', '1991-04-02', 'date');
    await app.save();
    await s.snap(app, 'props-saved', { of: '#right', fit: true });
    await resetModern();
  },
};

const conflict = {
  name: 'conflict',
  async run(s) {
    await resetModern();
    const app = await s.open('modern');
    await app.clickOn('marko');
    await app.value('age').fill('31');
    await gremlin('modern', "g.V().has('name', 'marko').property('age', 50)");
    await expect(app.page.locator('#drift')).toContainText('age', { timeout: 15_000 });
    await s.snap(app, 'conflict-drift', { of: '#right', fit: true });
    await app.button('Save').click();
    await expect(app.dialog).toBeVisible();
    await s.snap(app, 'conflict-dialog', { of: '#dialog', pad: 12 });
    await app.dialog.getByRole('button', { name: 'Cancel' }).click();
    await resetModern();
  },
};

const watch = {
  name: 'watch',
  async run(s) {
    await resetModern();
    const app = await s.open('modern', { viewport: { width: 1280, height: 900 } });
    await app.page.locator('#history-toggle').click();
    await gremlin('modern', "g.V().has('name', 'josh').property('age', 33)");
    await app.page.waitForTimeout(4000);
    await app.page.locator('#auto').uncheck();
    await gremlin('modern', "g.V().has('name', 'peter').property('age', 36)");
    await gremlin('modern', "g.addV('person').property('name', 'grace')");
    await app.page.waitForTimeout(14_000);
    await app.page.locator('#auto').check();
    await app.page.waitForTimeout(4000);
    await gremlin('modern', "g.V().has('name', 'lop').property('lang', 'go')");
    await app.page.waitForTimeout(4000);
    await app.page.getByLabel('How far back', { exact: true }).selectOption({ label: 'All' });
    await s.snap(app, 'watch-history', { of: '#history' });
    await resetModern();
  },
};

const consoleScene = {
  name: 'console',
  async run(s) {
    const app = await s.open('northwind', { viewport: { width: 1600, height: 900 } });
    const toggle = app.page.locator('#history-toggle');
    if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
    const query = app.page.locator('#query');
    await query.click();
    await query.pressSequentially("g.V().hasLabel('pro", { delay: 20 });
    await expect(app.page.locator('#complete li').first()).toBeVisible();
    await s.snap(app, 'console-suggest', { of: '#console' });
    await app.page.keyboard.press('Escape');
    await query.fill("g.V().hasLabel('product').has('unitPrice', gt(50)).project('name', 'price', 'stock').by('name').by('unitPrice').by('unitsInStock')");
    await app.page.keyboard.press('Control+Enter');
    await expect(app.page.locator('#results')).toContainText('results in');
    await s.snap(app, 'console-table', { of: '#console' });
  },
};

export default [properties, conflict, watch, consoleScene];
