// Named views: the bar that says which part of the graph is open.
import { expect, people, ui } from '../support/ui.js';
import { vertex } from '../support/stub.js';

const labeled = (label) => (graph) => graph.vertices.filter((v) => v.label === label).map((v) => v.id);
const TEAMS = { name: 'Teams', about: 'Only the teams.', start: ["g.V().hasLabel('team')"], gives: labeled('team') };
const PEOPLE = { name: 'People', start: ["g.V().hasLabel('person')"], time: 'joined', ranges: ['1d', '7d'], edges: "out('works_in')",
  gives: (graph, range) => labeled('person')(graph).slice(0, range === '1d' ? 1 : 3) };
const WHOLE = { name: 'Everything', whole: true };
const offered = (...views) => ({ ...people(), info: { views } });
const bar = (app) => app.page.locator('#viewbar');
const choice = (app) => app.page.locator('#open-view');
const range = (app, name) => app.page.locator('#ranges').getByRole('button', { name, exact: true });
const press = (app, id) => app.page.locator(id).click();

ui('a page opens with the first view, and Reset goes back to what it gives', offered(TEAMS, PEOPLE), async (app) => {
  expect(await app.names()).toEqual(['Core']);
  await expect(choice(app)).toHaveValue('Teams');
  await expect(app.page.locator('#ranges')).toBeHidden();
  await expect(app.page.locator('#view-sum')).toHaveText('1 vertex');
  await expect(app.page.locator('#show-all')).toBeDisabled();
  await app.choose('Cy');
  await expect.poll(() => app.names()).toEqual(['Core', 'Cy']);
  await app.clickOn('Core');
  await app.button('Focus').click();
  await expect.poll(() => app.names()).toEqual(['Ada', 'Core']);
  await app.page.locator('#show-all').click();
  await expect.poll(() => app.names()).toEqual(['Core']);
  await expect(app.page.locator('#show-all')).toBeDisabled();
});

ui('another view, a longer time and the whole graph are a choice away, and remembered', offered(TEAMS, PEOPLE, WHOLE), async (app) => {
  await choice(app).selectOption('People');
  await expect.poll(() => app.names()).toEqual(['Ada']);
  await expect(range(app, '1 day')).toHaveAttribute('aria-pressed', 'true');
  await range(app, '7 days').click();
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Cy']);
  await app.page.reload();
  await app.settled();
  expect(await app.names()).toEqual(['Ada', 'Ben', 'Cy']);
  await expect(range(app, '7 days')).toHaveAttribute('aria-pressed', 'true');
  await choice(app).selectOption('Everything');
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Core', 'Cy']);
  await expect(app.page.locator('#ranges')).toBeHidden();
});

ui('the bar says what a view is made of', offered(PEOPLE), async (app) => {
  await bar(app).getByRole('button', { name: 'What is in this view' }).click();
  await expect(app.page.locator('#view-about')).toContainText("g.V().hasLabel('person')");
  await expect(app.page.locator('#view-about')).toContainText('joined in the last 1 day, newest first');
  await expect(app.page.locator('#view-about')).toContainText("out('works_in')");
});

ui('what is new in the view appears, also after something was added by hand', offered(TEAMS), async (app, { graph }) => {
  graph.vertices.push(vertex(20, 'team', { name: 'Docs' }), vertex(21, 'person', { name: 'Dee' }));
  await expect.poll(() => app.names()).toEqual(['Core', 'Docs']);
  await app.choose('Cy');
  graph.vertices.push(vertex(22, 'team', { name: 'Ops' }));
  await expect.poll(() => app.names(), { timeout: 9000 }).toEqual(['Core', 'Cy', 'Docs', 'Ops']);
});

ui('a viewer without views has nothing to choose', people(), async (app) => {
  await expect(bar(app)).toBeHidden();
  await app.clickOn('Core');
  await app.button('Focus').click();
  await expect(bar(app)).toBeHidden();
});

ui('Back takes away what was added to a view, step by step, and brings back what Reset took away', offered(TEAMS), async (app) => {
  const names = (...list) => expect.poll(() => app.names()).toEqual(list);
  await expect(app.page.locator('#back')).toBeDisabled();
  await app.choose('Cy'); // not in the view
  await names('Core', 'Cy');
  await app.clickOn('Core');
  await press(app, '#expand');
  await names('Ada', 'Core', 'Cy');
  await app.button('Focus').click();
  await names('Ada', 'Core');
  await press(app, '#show-all');
  await names('Core');
  for (const before of [['Ada', 'Core'], ['Ada', 'Core', 'Cy'], ['Core', 'Cy'], ['Core']]) {
    await press(app, '#back');
    await names(...before);
  }
  await expect(app.page.locator('#back')).toBeDisabled();
  await expect(app.page.locator('#show-all')).toBeDisabled();
});

ui('the whole graph opens first where it is listed first, and is not to choose where it is not listed', offered(WHOLE, TEAMS), async (app) => {
  expect(await app.names()).toEqual(['Ada', 'Ben', 'Core', 'Cy']);
  await expect(choice(app).locator('option')).toHaveText(['Everything', 'Teams', 'New view…']);
  await choice(app).selectOption('Teams');
  await expect.poll(() => app.names()).toEqual(['Core']);
});

const builder = (app) => app.page.locator('#builder');
const row = (app, name) => builder(app).getByRole('group', { name, exact: true });

/** Fills in the builder for a view of what a query in the console gives. */
async function saveAs(app, query, name) {
  await app.page.locator('#query').fill(query);
  await app.page.getByRole('button', { name: 'Save as view' }).click();
  await builder(app).getByLabel('Name', { exact: true }).fill(name);
}

ui('a query of the console becomes a view of one’s own, which can be changed and deleted', people(), async (app, { own }) => {
  await expect(bar(app)).toBeHidden();
  await app.page.keyboard.press('`');
  await saveAs(app, "g.V().hasLabel('team')", 'Just teams');
  await app.page.getByRole('button', { name: 'Save and open' }).click();
  await expect.poll(() => app.names()).toEqual(['Core']);
  await expect(choice(app).locator('option')).toHaveText(['Whole graph', 'Just teams', 'New view…']);
  await app.page.reload();
  await app.settled();
  expect(await app.names()).toEqual(['Core']);
  own.clear(); // as a server that was started again
  await app.choose('Cy');
  await expect.poll(() => app.names()).toEqual(['Core', 'Cy']);

  await bar(app).getByRole('button', { name: 'What is in this view' }).click();
  await app.page.getByRole('button', { name: 'Edit', exact: true }).click();
  await row(app, 'Start from').getByRole('button', { name: 'Edit as Gremlin' }).click();
  await row(app, 'Start from').getByRole('textbox').fill('g.V().nonsense()');
  await app.page.getByRole('button', { name: 'Save and open' }).click();
  await expect(app.page.getByRole('alert')).toContainText('makes no sense'); // and no banner, since the page is where it was
  expect(await app.names()).toEqual(['Core', 'Cy']);
  await row(app, 'Start from').getByRole('textbox').fill("g.V().hasLabel('person')");
  await row(app, 'Start from').getByRole('button', { name: 'Choose from lists' }).click();
  await expect(builder(app).getByLabel('Label')).toHaveValue('Vperson');
  await builder(app).getByLabel('Name', { exact: true }).fill('Just people');
  await app.page.getByRole('button', { name: 'Save and open' }).click();
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Cy']);
  await expect(choice(app).locator('option')).toHaveText(['Whole graph', 'Just people', 'New view…']);

  await app.view('views');
  await app.page.getByRole('button', { name: 'Delete', exact: true }).click();
  await app.page.locator('#dialog').getByRole('button', { name: 'Delete' }).click();
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Core', 'Cy']);
  await expect(bar(app)).toBeHidden();
});

let slow = 0;
ui('the bar gives no count of what was there before while a view opens', { ...offered(WHOLE, TEAMS), delay: (name) => (name === 'graph' ? slow : 0) }, async (app) => {
  await expect(app.page.locator('#view-sum')).toHaveText('4 vertices');
  slow = 1500;
  await choice(app).selectOption('Teams');
  await expect(app.page.locator('#busy')).toContainText('Opening Teams…');
  await expect(app.page.locator('#view-sum')).toBeEmpty({ timeout: 1000 });
  await expect(app.page.locator('#view-sum')).toHaveText('1 vertex');
  await app.view('table'); // where the canvas cannot say so
  await choice(app).selectOption('Everything');
  await expect(app.page.locator('#view-sum')).toHaveText('Opening…');
  await expect(app.page.locator('#view-sum')).toHaveText('4 vertices');
});
