// Java applications store values that a viewer written in another language cannot
// read. They must not be in the way of anything else.
import { readFile } from 'node:fs/promises';
import { expect, test } from '../support/e2e.js';

const JOB = `g.addV('job').property('name', 'Backup').property('size', 5).property('unit', java.util.concurrent.TimeUnit.DAYS).property('when', java.time.Instant.ofEpochMilli(5)).iterate()
  g.addV('job').property('name', 'Cleanup').iterate()`;

test('a graph with an enum and an Instant opens, and the rest can be edited', async ({ app, main, gremlin }) => {
  await gremlin(JOB);
  await app.open(main.address);
  expect(await app.names()).toEqual(['Backup', 'Cleanup']);
  await app.clickOn('Backup');
  await expect(app.value('unit')).toHaveValue('DAYS');
  await expect(app.value('unit')).not.toBeEditable();
  await expect(app.panel).toContainText('can only show');
  await app.value('size').fill('6');
  await app.save();
  expect(await gremlin("v = g.V().has('name', 'Backup').next(); [v.value('size'), v.value('unit').getClass().getSimpleName(), v.value('when').getClass().getSimpleName()]")).toEqual([6, 'TimeUnit', 'Instant']);

  await app.button('Duplicate').click();
  await expect(app.toasts).toContainText('Not copied');
  await app.button('Create').click();
  await expect(app.button('Duplicate')).toBeVisible();
  expect(await gremlin("g.V().has('name', 'Backup').count()")).toEqual([2]);
});

test('an export says what it would leave out', async ({ app, main, gremlin }) => {
  await gremlin(JOB);
  await app.open(main.address);
  await app.page.locator('#export').click();
  await app.dialog.getByRole('button', { name: 'Export' }).click();
  await expect(app.dialog).toContainText('2 values');
  await expect(app.dialog).toContainText('job.unit, job.when');
  const download = app.page.waitForEvent('download');
  await app.dialog.getByRole('button', { name: 'Export without them' }).click();
  const text = await readFile(await (await download).path(), 'utf8');
  expect(text).toContain('Backup');
  expect(text).not.toContain('DAYS');
});
