// Share, by hand: one browser clicks, and another opens the link. What a link has to do is
// tested case by case in test/unit; this is whether the page around it does its part.
import { App } from '../support/app.js';
import { expect, people, star, ui } from '../support/ui.js';

/** Catches what the page copies. The tests have no clipboard that they may read. */
const catchCopies = (page) => page.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: (t) => { window.copied = t; return Promise.resolve(); } } }); });

async function share(app) {
  await app.page.evaluate(() => { delete window.copied; });
  await app.page.locator('#share').click();
  return app.page.evaluate(() => window.copied);
}

/** Opens a link in a browser of someone else, and closes that after looking. */
async function elsewhere(app, link, look) {
  const context = await app.page.context().browser().newContext();
  const other = new App(await context.newPage());
  await catchCopies(other.page);
  try {
    await other.page.goto(link);
    await expect.poll(() => other.page.locator('#canvas').evaluate((el) => Boolean(el._cyreg?.cy) && !el.matches('.blank, .waiting'))).toBe(true);
    await look(other);
    expect(other.errors).toEqual([]);
  } finally { await context.close(); }
}

/** The names on the canvas and in the panel, and the boxes on the left. */
const seen = async (app) => ({ names: await app.names(), title: await app.title().allInnerTexts(), off: await app.sidebar.locator('input[type=checkbox]:not(:checked)').count(), edges: await app.page.evaluate(() => document.querySelector('#canvas')._cyreg.cy.edges().length) });

ui('what was focused, expanded, hidden and turned off is there for someone else', { ...people(), open: false }, async (app, { port }) => {
  await catchCopies(app.page);
  await app.open(`http://gt.test:${port}`);
  await app.doubleClickOn('Ada');
  await app.clickOn('Ben');
  await app.page.keyboard.press('e');
  await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Core', 'Cy']);
  await app.settled();
  await app.clickOn('Core');
  await app.button('Hide').click();
  await app.sidebar.getByLabel('member_of').uncheck();
  await app.settled();
  await app.clickOn('Cy');
  const link = await share(app);
  await expect(app.toasts).toContainText('Copied a link to the whole canvas');
  const mine = await seen(app);
  expect(mine.names).toEqual(['Ada', 'Ben', 'Cy']);
  await elsewhere(app, link, async (other) => {
    await expect.poll(() => seen(other)).toEqual(mine);
    expect(other.page.url(), 'the address keeps it').toBe(link);
    await other.page.reload();
    await expect.poll(() => seen(other)).toEqual(mine);
    await other.page.keyboard.press('l');
    await expect.poll(() => other.page.evaluate(() => window.copied)).toBe(link);
    await other.settled();
    await other.page.locator('#show-all').click();
    await expect.poll(() => other.names()).toEqual(['Ada', 'Ben', 'Core', 'Cy']);
    expect(new URL(other.page.url()).hash, 'until it shows something else').toBe('');
  });
});

ui('Share with nothing done, and on the other tabs', people(), async (app) => {
  await app.view('table');
  await expect(app.page.locator('#share')).toBeHidden();
  await app.page.keyboard.press('l');
  await expect(app.toasts).toBeEmpty();
});

ui('a walk by hand through a graph that is only partly loaded', { ...star(60, { limit: 12 }), open: false }, async (app, { port }) => {
  await catchCopies(app.page);
  await app.open(`http://gt.test:${port}`);
  const press = async (key) => { await app.page.keyboard.press(key); await app.settled(); };
  const steps = [
    ['Focus', async () => { await app.choose('n3'); await app.button('Focus').click(); }],
    ['Expand', async () => { await app.choose('n1'); await press('e'); }],
    ['a hit that was not loaded', () => app.choose('n55')],
    ['Hide', () => app.button('Hide').click()],
    ['Back', () => press('b')],
    ['a search', async () => { await app.find('n4'); await app.hits.getByRole('option').first().waitFor(); await app.page.keyboard.press('Shift+Enter'); }],
    ['Expand after it', async () => { await app.choose('n5'); await press('e'); }],
    ['Reset', () => press('s')],
  ];
  for (const [name, step] of steps) {
    await step();
    await app.settled();
    const [link, mine] = [await share(app), await seen(app)];
    await elsewhere(app, link, (other) => expect.poll(() => seen(other), `${name}: ${link}`).toEqual(mine));
  }
});
