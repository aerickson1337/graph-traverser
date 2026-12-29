// The viewer inside another Go program (examples/embed): under a path, behind that
// program's login, with what each role may do decided per request.
import { plain } from '../../web/src/lib/value.ts';
import { embedded, expect, TEAMS, test } from '../support/e2e.js';

/**
 * Opens the viewer as someone with role, once it shows the graph that the test
 * wrote. The test writes past it, straight to the database, and the viewer shows
 * such changes within one read of the graph (3 seconds), not at once.
 */
const as = async (app, gremlin, host, role) => {
  const want = JSON.stringify((await gremlin('g.V().id()')).map(String).sort());
  await expect.poll(async () => {
    const res = await fetch(`http://127.0.0.1:${host.port}/tools/graph/api/graph`, { headers: { cookie: 'role=reader' } });
    return JSON.stringify((await res.json()).vertices.map((v) => String(plain(v.id))).sort());
  }).toBe(want);
  await app.page.context().addCookies([{ name: 'role', value: role, url: host.address }]);
  await app.open(`${host.address}/tools/graph/`);
};

test.describe('embedded', () => {
  let host;
  test.beforeAll(async () => { host = await embedded(); });
  test.afterAll(() => host.stop());

  test('under a path, a reader sees the graph and may change nothing', async ({ app, gremlin }) => {
    await gremlin(TEAMS);
    await as(app, gremlin, host, 'reader');
    expect(await app.names()).toEqual(['Ada', 'Ben', 'Core', 'Cy']);
    await app.clickOn('Ada');
    expect(await app.actions()).toEqual(['Focus', 'Hide', 'Copy as JSON', 'Copy link']);
    await expect(app.page.locator('#import')).toBeHidden();
    await expect(app.page.locator('#console-toggle')).toBeHidden();
    const status = await app.page.evaluate(async () => (await fetch('api/vertex', { method: 'POST', body: '{"label":"x","props":[]}' })).status);
    expect(status).toBe(403);
    expect(await gremlin('g.V().count()')).toEqual([4]);
    await expect(app.page.locator('#export')).toBeHidden();
    const [exported, info] = await app.page.evaluate(async () => [(await fetch('api/export')).status, await (await fetch('api/info')).json()]);
    expect(exported).toBe(403);
    expect(info).toMatchObject({ url: '', hidden: ['export', 'address'], connected: true });
  });

  test('an editor may edit, but not import or use the console', async ({ app, gremlin }) => {
    await gremlin(TEAMS);
    await as(app, gremlin, host, 'editor');
    await app.clickOn('Ben');
    expect(await app.actions()).toContain('Delete');
    await expect(app.page.locator('#export')).toBeVisible();
    await expect(app.page.locator('#conn'), 'where the database is').toBeHidden();
    await expect(app.page.locator('#import')).toBeHidden();
    await expect(app.page.locator('#console-toggle')).toBeHidden();
    await app.button('Delete').click();
    await app.dialog.getByRole('button', { name: 'Delete' }).click();
    await expect(app.toasts).toContainText('Deleted');
    await expect.poll(() => app.names()).toEqual(['Ada', 'Core', 'Cy']);
    expect(await gremlin("g.V().has('name', 'Ben').count()")).toEqual([0]);
  });

  test('an admin gets the console and import, and sees changes from elsewhere', async ({ app, gremlin }) => {
    await gremlin(TEAMS);
    await as(app, gremlin, host, 'admin');
    await expect(app.page.locator('#import')).toBeVisible();
    await expect(app.page.locator('#console-toggle')).toBeVisible();
    await gremlin("g.addV('person').property('name', 'Dee').iterate()");
    await expect.poll(() => app.names()).toEqual(['Ada', 'Ben', 'Core', 'Cy', 'Dee']);
  });

  test('without the login, nothing is served', async () => {
    expect((await fetch(`${host.address.replace('gt.test', '127.0.0.1')}/tools/graph/`)).status).toBe(401);
  });
});
