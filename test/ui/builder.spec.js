// The Views tab: the builder for a view of one's own, and the views there are.
import { expect, people, ui } from '../support/ui.js';
import { vertex } from '../support/stub.js';

const labeled = (label) => (graph) => graph.vertices.filter((v) => v.label === label).map((v) => v.id);
const TEAMS = { name: 'Teams', about: 'Only the teams.', start: ["g.V().hasLabel('team')"], gives: labeled('team') };
const PEOPLE = { name: 'People', start: ["g.V().hasLabel('person')"], time: 'joined', ranges: ['1d', '7d'], edges: "out('works_in')",
  gives: (graph, range) => labeled('person')(graph).slice(0, range === '1d' ? 1 : 3) };
const WHOLE = { name: 'Everything', whole: true };
const offered = (...views) => ({ ...people(), info: { views } });
const choice = (app) => app.page.locator('#open-view');
const builder = (app) => app.page.locator('#builder');
const list = (app) => app.page.locator('.view-list');
const page = (app) => app.page.locator('.view-page');
const row = (app, name) => builder(app).getByRole('group', { name, exact: true });
const kept = (app) => app.page.evaluate(() => JSON.parse(Object.entries(localStorage).find(([k]) => /views$/.test(k))[1]));

const order = (id, props) => vertex(id, 'order', { total: 12, ...props });
const dated = { vertices: [order(1, { name: 'one', made: 1782125520000, seen: 1782125520 }), order(2, { name: 'two', made: 1782125530000, seen: 1782125530 }), vertex(3, 'person', { name: 'Ada' })], edges: [] };
ui('a view is made by choosing: the label, the property that says when, and how far back', { ...dated, info: { views: [WHOLE, TEAMS] } }, async (app) => {
  await choice(app).selectOption('New view…');
  await expect(choice(app)).toHaveValue('Everything');
  await expect(builder(app).getByLabel('Label')).toHaveValue('Vorder'); // the most common one
  const time = builder(app).getByLabel('Property that says when');
  await expect(time.locator('option')).toHaveText(['Any time', /^made: Jun 22, 2026/, /^seen: Jun 22, 2026/, 'Another property…']);
  await expect(row(app, 'How far back')).toBeHidden();
  await time.selectOption('made');
  await expect(row(app, 'Time')).toContainText('In milliseconds since 1970.');
  const length = (name) => row(app, 'How far back').getByRole('button', { name, exact: true });
  await expect(length('7 days')).toHaveAttribute('aria-pressed', 'true');
  await length('30 days').click();
  await row(app, 'How far back').getByLabel('Another length').fill('90');
  await row(app, 'How far back').getByLabel('Unit').selectOption('minutes');
  await length('Add').click();
  await expect(row(app, 'How far back')).toContainText('opens with 90 minutes');
  await expect(length('90 minutes')).toBeHidden(); // it is no switch: it has a way to take it away
  await length('Remove 90 minutes').click();
  await expect(row(app, 'How far back')).toContainText('opens with 1 day');
  await row(app, 'How far back').getByLabel('Another length').fill('90');
  await row(app, 'How far back').getByLabel('Unit').selectOption('minutes');
  await length('Add').click();
  await expect(builder(app).getByLabel('Name', { exact: true })).toHaveValue('Recent order');
  await app.page.getByRole('button', { name: 'Save and open' }).click();
  await expect(app.page.locator('#ranges button')).toHaveText(['90 minutes', '1 day', '7 days'], { useInnerText: true });
  expect(await kept(app)).toEqual([{ name: 'Recent order', start: ["g.V().hasLabel('order')"], edges: 'both()', time: 'made', ranges: ['90m', '1d', '7d'] }]);

  await expect(app.page.locator('#view-graph')).toBeVisible(); // it opened

  await app.view('views');
  await expect(page(app).getByRole('heading')).toHaveText('Recent order');
  await builder(app).getByLabel('Label').selectOption('Vperson');
  await expect(row(app, 'Time')).toContainText('No property of person looks like a time.');
  await list(app).getByRole('button', { name: 'Everything' }).click();
  await app.page.locator('#dialog').getByRole('button', { name: 'Cancel' }).click(); // it is not saved
  await expect(builder(app).getByLabel('Label')).toHaveValue('Vperson');
  await app.view('graph');
  await app.view('views');
  await expect(builder(app).getByLabel('Label')).toHaveValue('Vperson'); // as it was left
});

ui('the edges and one value to look for are chosen from those of the label', people(), async (app) => {
  await app.view('views');
  await expect(builder(app).getByLabel('Label')).toHaveValue('Vperson');
  await builder(app).getByLabel('Only where').selectOption('name');
  await expect(builder(app).getByLabel('Value of name').locator('option')).toHaveText(['choose one', 'Ada', 'Ben', 'Cy', 'Another value…']);
  await app.page.getByRole('button', { name: 'Save and open' }).click(); // the browser asks for a value
  await expect(builder(app)).toBeVisible();
  await builder(app).getByLabel('Value of name').selectOption('Another value…');
  await builder(app).getByLabel('Value of name').fill('Dee');
  await expect(builder(app).getByLabel('Name', { exact: true })).toHaveValue('person, Dee');
  await builder(app).getByLabel('Only where').selectOption('name');
  await builder(app).getByLabel('Only where').selectOption('');
  await builder(app).getByLabel('Only where').selectOption('name');
  await builder(app).getByLabel('Value of name').selectOption('Ada');
  await expect(builder(app).getByLabel('Name', { exact: true })).toHaveValue('person, Ada');
  await row(app, 'Start from').getByRole('button', { name: 'Edit as Gremlin' }).click();
  await expect(row(app, 'Start from').getByRole('textbox')).toHaveValue("g.V().has('person', 'name', 'Ada')");
  const edges = row(app, 'Edges');
  await expect(edges.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
  await edges.getByRole('button', { name: 'member_of team' }).click();
  await expect(edges.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'false');
  await expect(edges.getByRole('button', { name: /^member_of/ })).toBeFocused();
  await edges.getByRole('button', { name: 'Edit as Gremlin' }).click();
  await expect(edges.getByRole('textbox')).toHaveValue("both('member_of')");
  await edges.getByRole('textbox').fill("out('member_of')");
  await expect(edges.getByRole('textbox')).toHaveValue("out('member_of')");
});

let reading = 0;
ui('the builder says what it still reads, and what a view gives before it is saved', { ...people(), delay: (name) => (name === 'console' ? reading : 0) }, async (app) => {
  await app.view('views');
  await expect(builder(app).getByLabel('Label')).toHaveValue('Vperson');
  reading = 1200;
  await builder(app).getByLabel('Only where').selectOption('name');
  await expect(row(app, 'Start from')).toContainText('Reading the values…');
  await expect(builder(app).getByLabel('Value of name')).toBeDisabled();
  await expect(builder(app).getByLabel('Value of name')).toBeEnabled();
  await expect(row(app, 'Start from')).not.toContainText('Reading');
  await builder(app).getByLabel('Label').selectOption('Vteam');
  await expect(row(app, 'Time')).toContainText('Looking for properties that say when…');
  await expect(row(app, 'Time')).toContainText('No property of team looks like a time.');
  await app.page.getByRole('button', { name: 'Preview' }).click();
  await expect(builder(app).locator('.gives')).toContainText('1 vertex and 0 edges');
  await row(app, 'Edges').getByRole('button', { name: 'None' }).click();
  await expect(builder(app).locator('.gives')).toBeEmpty(); // it was of something else
});

let looking = 0;
const many = { vertices: Array.from({ length: 700 }, (_, i) => vertex(i + 1, 'order', { name: `order ${i + 1}` })), edges: [] };
ui('a property with too many values to list is searched while one types', { ...many, delay: (name) => (name === 'search' ? looking : 0) }, async (app) => {
  await app.view('views');
  await builder(app).getByLabel('Only where').selectOption('name');
  const box = builder(app).getByRole('combobox', { name: 'Value of name' });
  const values = app.page.locator('#value-list');
  await box.click();
  await expect(values.getByRole('option')).toHaveCount(50);
  await expect(values).toContainText('Type to find more.');
  looking = 1200;
  await box.fill('order 69'); // the first 500 have only itself
  await expect(values.getByText('Searching the graph…')).toBeInViewport();
  await expect(builder(app).locator('.combo .spinner')).toBeVisible();
  await expect(values.getByRole('option')).toHaveText(['order 69', 'order 690', 'order 691', 'order 692', 'order 693', 'order 694', 'order 695', 'order 696', 'order 697', 'order 698', 'order 699']);
  await expect(values).not.toContainText('Searching');
  await expect(builder(app).locator('.combo .spinner')).toBeHidden();
  await box.press('ArrowDown');
  await box.press('ArrowDown');
  await box.press('Enter');
  await expect(box).toHaveValue('order 690');
  await expect(values).toBeHidden();
  await expect(builder(app).getByLabel('Name', { exact: true })).toHaveValue('order, order 690');
  await box.fill('nothing');
  await expect(values).toContainText('No order has a name like that.');
  await box.press('Escape');
  await expect(values).toBeHidden();
  await expect(box).toBeFocused();
});

ui('the Views tab says what it reads before it knows the labels', { ...people(), delay: (name) => (name === 'schema' ? 4000 : 0) }, async (app) => {
  await app.view('views');
  await expect(builder(app)).toContainText('Reading the labels…', { timeout: 1000 });
  await expect(list(app)).toContainText('Whole graph');
  await expect(builder(app).getByLabel('Label', { exact: true })).toBeVisible({ timeout: 3000 }); // those that are loaded, meanwhile
  await expect(builder(app)).toContainText('Reading all labels…');
  await expect(builder(app)).not.toContainText('Reading all labels…');
});

let slowly = 0;
ui('what takes longer than a moment says so, on any tab', { ...people(), limit: 2, delay: (name) => (name === 'subgraph' || name === 'delete/preview' ? slowly : 0) }, async (app) => {
  const notice = app.page.locator('#toasts .working');
  await app.view('table');
  slowly = 1500;
  await app.choose('Cy');
  await expect(notice).toContainText('Loading what you chose…');
  await expect(notice).toBeHidden();
  await app.view('graph');
  await app.clickOn('Cy');
  await app.page.locator('#expand').click();
  await expect(app.page.locator('#expand')).toHaveAttribute('aria-busy', 'true');
  await expect(app.page.locator('#expand')).not.toHaveAttribute('aria-busy');
  await expect(notice).toBeHidden();
  await app.button('Delete').click();
  await expect(notice).toContainText('Counting the edges');
  await expect(app.page.locator('#dialog')).toContainText('Delete “Cy”?');
  await expect(notice).toBeHidden();
});

ui('the views of the server are there to read, open and copy', offered(TEAMS, PEOPLE), async (app) => {
  await app.view('views');
  await expect(page(app).getByRole('heading')).toHaveText('Teams');
  await expect(page(app)).toContainText('Only the teams.');
  await expect(page(app).getByRole('button', { name: 'Delete' })).toBeHidden();
  await list(app).getByRole('button', { name: 'People' }).click();
  await expect(page(app)).toContainText('1 day, 7 days');
  await page(app).getByRole('button', { name: 'Open' }).click();
  await expect.poll(() => app.names()).toEqual(['Ada']);
  await app.view('views');
  await page(app).getByRole('button', { name: 'Make a copy' }).click();
  await expect(builder(app).getByLabel('Name', { exact: true })).toHaveValue('People copy');
  await expect(row(app, 'Edges').getByRole('textbox')).toHaveValue("out('works_in')"); // one direction is for Gremlin
});

ui('without a console nobody can make a view, so there is no tab for it, and the bar opens those there are', { ...offered(TEAMS), info: { views: [TEAMS], console: 'off' } }, async (app) => {
  await expect(app.page.locator('#open-view')).toBeVisible();
  await expect(app.page.locator('#tabs [data-view=views]')).toBeHidden();
  await app.page.locator('#about-view').click();
  await expect(app.page.locator('#view-about')).toContainText('Start from');
});
