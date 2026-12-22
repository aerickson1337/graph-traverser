// Moving around: what a double click and Back show, the panes, Export, and an empty graph.
import { expect, people, ui } from '../support/ui.js';

ui('selecting something opens the properties, even where they were folded', people(), async (app) => {
  await app.page.locator('#right-rail').click();
  await expect(app.panel).toBeHidden();
  await app.settled();
  await app.clickOn('Ben');
  await expect(app.panel).toBeVisible();
  await expect(app.title()).toHaveText('Ben');
});

ui('Export asks first, as Import does', people(), async (app) => {
  let downloads = 0;
  app.page.on('download', () => { downloads++; });
  await app.page.locator('#export').click();
  await expect(app.dialog).toContainText('all 4 vertices and 3 edges');
  await app.dialog.getByRole('button', { name: 'Cancel' }).click();
  await app.page.waitForTimeout(300);
  expect(downloads, 'nothing was downloaded').toBe(0);
  const file = app.page.waitForEvent('download');
  await app.page.locator('#export').click();
  await app.dialog.getByRole('button', { name: 'Export' }).click();
  expect((await file).suggestedFilename()).toMatch(/\.json$/);
});

ui('an empty graph offers, in the schema view, to fill it', people(), async (app, { graph }) => {
  graph.vertices.length = 0;
  graph.edges.length = 0;
  await expect.poll(() => app.page.evaluate(() => document.querySelectorAll('#canvas').length && document.querySelector('#canvas')._cyreg.cy.nodes().length)).toBe(0);
  await app.view('schema');
  await expect(app.page.locator('#view-schema h2')).toHaveText('The graph is empty');
  await app.page.getByRole('button', { name: 'Generate test data…' }).click();
  await expect(app.dialog).toContainText('Drop a schema file here, or paste its JSON');
});

ui('a double click shows only that vertex and its neighbors, and Back goes back', people(), async (app) => {
  const back = app.page.locator('#back');
  await expect(back).toBeDisabled();
  await app.doubleClickOn('Ada');
  expect(await app.names()).toEqual(['Ada', 'Ben', 'Core']);
  await app.doubleClickOn('Ben');
  expect(await app.names(), 'Core, a neighbor of Ada only, is gone').toEqual(['Ada', 'Ben', 'Cy']);
  await back.click();
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Core']);
  await app.page.keyboard.press('b');
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Core', 'Cy']);
  await expect(back).toBeDisabled();
  await expect(app.page.locator('#show-all'), 'all is shown').toBeDisabled();
});

ui('two quick clicks on different vertices are no double click', people(), async (app) => {
  const [ben, core] = [await app.spot('Ben'), await app.spot('Core')];
  await app.page.mouse.click(...ben);
  await app.page.mouse.click(...core);
  await app.page.waitForTimeout(500);
  expect(await app.names(), 'nothing is focused').toEqual(['Ada', 'Ben', 'Core', 'Cy']);
  await expect(app.title()).toHaveText('Core');
  const box = await app.page.locator('#canvas').boundingBox();
  await app.page.mouse.click(box.x + 30, box.y + box.height - 40);
  await app.page.mouse.click(box.x + box.width - 30, box.y + box.height - 40);
  await app.page.waitForTimeout(500);
  await expect(app.page.locator('#right [name=label]'), 'nor are two on the empty canvas').toHaveCount(0);
  await app.page.mouse.dblclick(...core);
  await expect.poll(() => app.names(), 'a real one still focuses').toEqual(['Ada', 'Core']);
});

ui('Back undoes Expand and Hide, one at a time, and moves nothing else', people(), async (app) => {
  const places = () => app.page.evaluate(() => Object.fromEntries([...document.querySelector('#canvas')._cyreg.cy.nodes()].map((n) => [n.data('text').split(' ')[0], n.position()])));
  const back = app.page.locator('#back');
  await app.doubleClickOn('Ada');
  await app.settled();
  const focused = await places();
  await app.clickOn('Ben');
  await app.page.keyboard.press('e');
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Core', 'Cy']);
  await app.page.keyboard.press('e'); // nothing is left to add, so this is no step
  const expanded = await places();
  await app.clickOn('Core');
  await app.button('Hide').click();
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Cy']);
  await back.click();
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Core', 'Cy']);
  expect(await places(), 'what was hidden is where it was').toEqual(expanded);
  await back.click();
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Core']);
  expect(await places()).toEqual(focused);
  await back.click();
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Core', 'Cy']);
  await expect(back).toBeDisabled();
});

ui('Back shows again what was hidden from the whole graph, where it was', people(), async (app) => {
  const places = () => app.page.evaluate(() => Object.fromEntries([...document.querySelector('#canvas')._cyreg.cy.nodes()].map((n) => [n.id(), n.position()])));
  const before = await places();
  await app.clickOn('Core');
  await app.button('Hide').click();
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Cy']);
  await app.page.keyboard.press('b');
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Core', 'Cy']);
  expect(await places()).toEqual(before);
});

ui('a narrowed view counts hidden neighbours after the caption', people(), async (app) => {
  await app.doubleClickOn('Ada');
  const texts = await app.page.evaluate(() => [...document.querySelector('#canvas')._cyreg.cy.nodes()].map((n) => n.data('text')));
  expect(texts).toEqual(['Ada', 'Ben  +1', 'Core']);
});

ui('focus fading and near edges follow selection changes and connect mode', people(), async (app) => {
  const classes = () => app.page.evaluate(() => {
    const cy = document.querySelector('#canvas')._cyreg.cy;
    const at = (id) => ({ faded: cy.getElementById(id).hasClass('faded'), near: cy.getElementById(id).hasClass('near') });
    return { ada: at('v:int:1'), ben: at('v:int:2'), cy: at('v:int:3'), core: at('v:int:4'), knows1: at('e:int:10'), knows2: at('e:int:11'), member: at('e:int:12') };
  });
  const clean = { faded: false, near: false };
  await app.clickOn('Ada');
  expect(await classes()).toEqual({
    ada: clean, ben: clean, cy: { faded: true, near: false }, core: clean,
    knows1: { faded: false, near: true }, knows2: { faded: true, near: false }, member: { faded: false, near: true },
  });
  await app.page.waitForTimeout(500); // keep the next click from being read as a double click
  await app.clickOn('Ben');
  expect(await classes()).toEqual({
    ada: clean, ben: clean, cy: clean, core: { faded: true, near: false },
    knows1: { faded: false, near: true }, knows2: { faded: false, near: true }, member: { faded: true, near: false },
  });
  await app.page.keyboard.press('c');
  expect(await classes(), 'connect mode makes every vertex a possible target').toEqual({
    ada: clean, ben: clean, cy: clean, core: clean,
    knows1: { faded: false, near: true }, knows2: { faded: false, near: true }, member: clean,
  });
  await app.button('Cancel').click();
  await expect.poll(async () => (await classes()).core.faded, 'the fade returns when connect mode ends').toBe(true);
  await app.page.evaluate(() => { document.querySelector('#canvas')._cyreg.cy.elements().unselect(); });
  await expect.poll(async () => {
    const found = await classes();
    return [found.ada, found.ben, found.cy, found.core, found.knows1, found.knows2, found.member].every((x) => !x.faded && !x.near);
  }, 'clearing the selection removes fade and near classes').toBe(true);
});
