// The pictures of the how-to guides on files: export, import, test data.
import { expect } from '@playwright/test';
import { resetPlain } from '../lib.mjs';

const backup = {
  name: 'backup',
  async run(s) {
    const app = await s.open('northwind');
    await app.page.locator('#export').click();
    await expect(app.dialog).toBeVisible();
    await s.snap(app, 'backup-export', { of: '#dialog', pad: 12 });
  },
};

const testData = {
  name: 'test-data',
  async run(s) {
    await resetPlain({ shop: true });
    const app = await s.open('plain', { viewport: { width: 1280, height: 900 } });
    await app.view('schema');
    await app.page.locator('#schema-pane').getByRole('button', { name: 'Generate test data…' }).click();
    await expect(app.dialog.getByRole('status')).toContainText('vertex labels');
    await app.dialog.getByLabel('Vertices').fill('300');
    await app.dialog.getByLabel('Seed').fill('42');
    await s.snap(app, 'testdata-dialog', { of: '#dialog', pad: 12 });
    await app.dialog.getByRole('button', { name: 'Generate' }).click();
    await expect(app.page.locator('#schema-pane')).toContainText('order', { timeout: 30_000 });
    await app.view('graph');
    await app.settled();
    // On a busy machine the arranging starts late: wait for its end, not for a pause.
    await expect(app.page.locator('#busy-text')).toHaveText(/^362 vertices and .* ready$/, { timeout: 60_000 });
    await app.settled();
    await s.snap(app, 'testdata-graph');
    await resetPlain();
  },
};

export default [backup, testData];
