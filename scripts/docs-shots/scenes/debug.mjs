// The pictures of the tutorial "Find and fix what your app wrote".
import { expect } from '@playwright/test';
import { gremlin, resetPlain } from '../lib.mjs';
import { run } from './tutorials.mjs';

/** Find and fix what your app wrote: the shop with three planted bugs. */
const debugApp = {
  name: 'debug-app',
  async run(s) {
    await resetPlain();
    const app = await s.open('plain', { empty: true, viewport: { width: 1280, height: 900 } });
    await s.snap(app, 'debug-empty');
    await app.page.locator('#import').click();
    await app.dialog.locator('input[type=file]').setInputFiles('docs/assets/files/shop.json');
    await s.snap(app, 'debug-import', { of: '#dialog', pad: 12 });
    await app.dialog.getByRole('button', { name: 'Import' }).click();
    await app.settled();
    await app.page.waitForTimeout(800);
    await s.snap(app, 'debug-imported');

    await app.view('schema');
    await app.page.locator('#schema-map').waitFor();
    await app.page.waitForTimeout(1500);
    await s.snap(app, 'debug-schema');
    await app.page.locator('#schema-pane').getByRole('button', { name: /^order/ }).first().click();
    await app.page.waitForTimeout(600);
    await s.snap(app, 'debug-schema-order', { of: '#schema-pane', fit: true });

    await app.view('graph');
    await app.settled();
    await app.sidebar.locator('button.mixed').click();
    await app.page.waitForTimeout(600);
    await s.snap(app, 'debug-mixed');
    for (const order of ['order 1031', 'order 1032', 'order 1033']) {
      await app.panel.getByRole('button', { name: order, exact: true }).or(app.panel.getByRole('link', { name: order, exact: true })).first().click()
        .catch(async () => { await app.choose(order); });
      await expect(app.title()).toHaveText(order);
      await app.type('total').selectOption('double');
      if (order === 'order 1031') await s.snap(app, 'debug-fix-type', { of: '#right', fit: true });
      await app.save();
      await app.sidebar.locator('button.mixed').click().catch(() => {});
    }

    await app.page.locator('#history-toggle').click();
    await run(app, "g.V().hasLabel('order').where(out('placed'))");
    await app.page.locator('#results').getByRole('button', { name: 'Show 2 vertices on the graph' }).click();
    await app.settled();
    await app.choose('order 1026');
    await app.button('Focus').click();
    await app.settled();
    await app.page.waitForTimeout(500);
    await app.clickOn('order 1026');
    await expect(app.title()).toHaveText('order 1026');
    await s.snap(app, 'debug-reversed');
    await app.page.keyboard.press('c');
    await app.clickOn('Gus Lindqvist');
    await expect(app.title()).toHaveText('New edge');
    await app.panel.getByRole('button', { name: 'Swap direction' }).click();
    await s.snap(app, 'debug-swap', { of: '#right', fit: true });
    await app.button('Create').click();
    await expect(app.title()).toHaveText('placed');
    // As the tutorial does it: the wrong edge, from the order's list of edges.
    await app.clickOn('order 1026');
    await app.panel.locator('details', { hasText: 'placed →' }).getByRole('button', { name: 'edge' }).click();
    await expect(app.panel).toContainText('Gus Lindqvist');
    await app.page.keyboard.press('Delete');
    await app.dialog.getByRole('button', { name: 'Delete' }).click();
    await expect.poll(async () => (await gremlin('plain', "g.V().has('name', 'order 1026').out('placed').count()"))[0].v).toBe('0');

    await run(app, "g.V().hasLabel('order').not(bothE('placed'))");
    await app.page.locator('#results').getByRole('button', { name: 'Show 2 vertices on the graph' }).click();
    await app.settled();
    await s.snap(app, 'debug-orphans');
  },
};

export default [debugApp];
