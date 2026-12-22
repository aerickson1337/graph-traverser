// The list of properties in the forms.
import { expect, people, ui } from '../support/ui.js';
import { vertex } from '../support/stub.js';

ui('a value is checked when it is left, and not while it is typed', people(), async (app) => {
  await app.clickOn('Cy');
  await app.addProp('age', 'nine', 'int');
  const error = app.panel.locator('.error');
  const type = app.panel.locator('.prop').last().locator('select.type');
  await expect(error).toHaveCount(0);
  await app.page.keyboard.press('Tab');
  await expect(error).toHaveText('Whole numbers only');
  await app.value('age').fill('9');
  await expect(error, 'it goes with the first key').toHaveCount(0);
  await type.selectOption('uuid');
  await expect(error, 'another type is checked at once').toHaveText('Not a UUID');
  await type.selectOption('int');
  await expect(error).toHaveCount(0);
});

const nothing = { key: 'left', value: { t: 'null', v: null } };

ui('a null can stay, be copied, and become a value', people(), async (app, { graph }) => {
  graph.vertices[2] = { ...vertex(3, 'person', { name: 'Cy' }), props: [...vertex(3, 'person', { name: 'Cy' }).props, nothing] };
  await app.clickOn('Cy');
  await expect(app.value('left')).toHaveValue('null');
  await app.button('Duplicate').click();
  await app.value('name').fill('Dot');
  await app.button('Create').click();
  await expect.poll(() => graph.vertices.at(-1).props).toContainEqual(nothing);
  await app.settled();
  await app.clickOn('Cy');
  await app.type('left').selectOption('int');
  await expect(app.value('left')).toHaveValue('');
  await app.value('left').fill('4');
  const sent = app.page.waitForRequest((r) => r.url().endsWith('/api/update'));
  await app.button('Save').click();
  const { base, want } = (await sent).postDataJSON();
  expect(base).toContainEqual(nothing);
  expect(want).toContainEqual({ key: 'left', value: { t: 'int', v: '4' } });
});
