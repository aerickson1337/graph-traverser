// Viewers for others to use: with less of a console, and several at one address.
import { expect, people, ui } from '../support/ui.js';

ui('a viewer without a console offers none, but still lets you edit', { ...people(), info: { console: 'off' } }, async (app) => {
  await expect(app.page.locator('#console-toggle')).toBeHidden();
  await app.page.keyboard.press('`');
  await expect(app.page.locator('#console')).toBeHidden();
  await expect(app.page.locator('.help')).toContainText('New vertex');
  await expect(app.page.locator('.help')).not.toContainText('console');
});

ui('a console for traversals only says so, and the corner names the graph', { ...people(), info: { console: 'traversals', source: 'northwind' } }, async (app) => {
  await app.page.keyboard.press('`');
  await expect(app.page.locator('#results')).toContainText('traversals only');
  await expect(app.page.locator('#conn')).toContainText('northwind');
});

ui('viewers below different paths keep their settings apart', people(), async (app) => {
  const keys = () => app.page.evaluate(async () => {
    const { save, saved } = await import('/js/model/state.js');
    save('probe', location.pathname);
    history.replaceState(null, '', '/northwind/');
    const elsewhere = saved('probe', 'nothing');
    save('probe', location.pathname);
    history.replaceState(null, '', '/');
    return [elsewhere, saved('probe', 'nothing')];
  });
  expect(await keys()).toEqual(['nothing', '/']);
});
