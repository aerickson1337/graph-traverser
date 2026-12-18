// The schema view: the map, and the pane beside it.
import { expect, people, ui } from '../support/ui.js';

const map = (app, fn, arg) => app.page.evaluate(([f, a]) => new Function('cy', 'a', `return (${f})(cy, a)`)(document.querySelector('#schema-map')._cyreg.cy, a), [fn.toString(), arg]);

ui('the pane lists every label, and shows one that is chosen there or on the map', people(), async (app) => {
  await app.view('schema');
  const pane = app.page.locator('#schema-pane');
  await expect(pane).toContainText('2 vertex labels');
  await expect(pane).toContainText('2 edge labels');
  await pane.getByRole('button', { name: /^knows / }).click();
  await expect(pane.locator('h2')).toContainText('knows');
  await expect(pane.locator('.connections tr')).toHaveText([/person.*knows.*person.*2/]);
  expect(await map(app, (cy) => [cy.getElementById('vperson').hasClass('faded'), cy.getElementById('vteam').hasClass('faded')]), 'the rest of the map fades').toEqual([false, true]);

  await pane.getByRole('button', { name: 'All labels' }).click();
  await expect(pane).toContainText('2 vertex labels');
  expect(await map(app, (cy) => cy.elements('.faded').length)).toBe(0);

  const at = await map(app, (cy) => cy.getElementById('vteam').renderedPosition());
  const box = await app.page.locator('#schema-map').boundingBox();
  await app.page.mouse.click(box.x + at.x, box.y + at.y);
  await expect(pane.locator('h2')).toContainText('team');
  await expect(pane.locator('tr', { hasText: 'name' })).toContainText('on all');
  await app.page.mouse.click(box.x + 8, box.y + 8);
  await expect(pane, 'a click beside the labels shows them all again').toContainText('2 vertex labels');
});

ui('a property only some have says how many, and the pane keeps its width', people(), async (app) => {
  await app.view('schema');
  const pane = app.page.locator('#schema-pane');
  await pane.getByRole('button', { name: /^person / }).click();
  await expect(pane.locator('tr', { hasText: 'salad' })).toContainText('on 1 of 3');
  const before = (await pane.boundingBox()).width;
  await app.page.locator('#schema-split').focus();
  await app.page.keyboard.press('ArrowLeft');
  await app.page.keyboard.press('ArrowLeft');
  expect((await pane.boundingBox()).width).toBeCloseTo(before + 40, 0);
  await app.page.reload();
  await app.view('schema');
  expect((await pane.boundingBox()).width, 'remembered').toBeCloseTo(before + 40, 0);
});
