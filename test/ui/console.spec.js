// The console's suggestions: steps after a dot, and the graph's labels and keys in quotes.
import { expect, people, ui } from '../support/ui.js';

const open = async (app) => {
  await app.page.keyboard.press('`');
  const box = app.page.locator('#query');
  await expect(box).toBeFocused();
  return box;
};
const list = (app) => app.page.locator('#complete');
const offered = (app) => list(app).locator('li .text').allInnerTexts();

ui('a step, then a label of the graph, without leaving the keyboard', people(), async (app) => {
  const box = await open(app);
  await app.page.keyboard.type('g.V().hasL');
  await expect(list(app)).toBeVisible();
  expect(await offered(app)).toEqual(['hasLabel']);
  await app.page.keyboard.press('Enter');
  await expect(box).toHaveValue("g.V().hasLabel('')");
  await expect.poll(() => offered(app)).toEqual(['person', 'team', 'knows', 'member_of']);
  await app.page.keyboard.type('te');
  await expect.poll(() => offered(app)).toEqual(['team']);
  await app.page.keyboard.press('Tab');
  await expect(box).toHaveValue("g.V().hasLabel('team')");
  await expect(list(app)).toBeHidden();
  // Enter runs nothing while the list is open, and Ctrl+Enter still runs the query.
  await app.page.keyboard.press('End');
  await app.page.keyboard.type('.val');
  await expect(list(app)).toBeVisible();
  await app.page.keyboard.press('ArrowDown');
  await app.page.keyboard.press('Enter');
  await expect(box).toHaveValue("g.V().hasLabel('team').valueMap('')");
  await app.page.keyboard.type('na');
  await app.page.keyboard.press('Enter');
  await expect(box).toHaveValue("g.V().hasLabel('team').valueMap('name')");
});

ui('Ctrl+Space asks, Escape closes, and ↑ still brings back earlier queries', people(), async (app) => {
  const box = await open(app);
  await app.page.keyboard.press('Control+Space');
  expect(await offered(app)).toEqual(['g']);
  await app.page.keyboard.press('Escape');
  await expect(list(app)).toBeHidden();
  await expect(app.page.locator('#console')).toBeVisible();
  await app.page.keyboard.type('g.V().count()');
  await app.page.keyboard.press('Control+Enter');
  await expect(app.page.locator('#results')).not.toContainText('Running');
  await box.fill('');
  await app.page.keyboard.press('ArrowUp');
  await expect(box).toHaveValue('g.V().count()');
});

ui('a suggestion can be clicked', people(), async (app) => {
  const box = await open(app);
  await app.page.keyboard.type("g.V().has('sa");
  await expect.poll(() => offered(app)).toEqual(['salad']);
  await list(app).locator('li').first().click();
  await expect(box).toHaveValue("g.V().has('salad'"); // the quote it opened is closed
  await expect(box).toBeFocused();
});
