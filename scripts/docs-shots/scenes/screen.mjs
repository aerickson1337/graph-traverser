// The pictures of the reference's map of the screen, and of roles and modes.
import { mark } from '../lib.mjs';

/** A reader and an editor, side by side: what a Policy or -read-only hides. */
const roles = {
  name: 'embed-roles',
  async run(s) {
    const reader = await s.open('readonly', { viewport: { width: 1280, height: 1000 } });
    const editor = await s.open('northwind', { viewport: { width: 1280, height: 1000 } });
    for (const app of [reader, editor]) await app.choose('Alfreds Futterkiste');
    await s.pair(reader, editor, 'embed-roles', '#right');
  },
};

/** The whole screen with numbered markers, for the reference's map of it. */
const map = {
  name: 'screen-map',
  async run(s) {
    const app = await s.open('northwind', { viewport: { width: 1600, height: 900 } });
    const toggle = app.page.locator('#history-toggle');
    if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
    await app.choose('Alfreds Futterkiste');
    await app.button('Focus').click();
    await app.settled();
    await app.fit();
    await app.clickOn('order 11011');
    await app.page.waitForTimeout(2200); // the note "ready" goes
    await mark(app, [
      [1, '#conn', 'bl'], [2, '#top label.switch', 'bl'], [3, '#search', 'bl'], [4, '#tabs', 'bl'], [5, '#console-toggle', 'bl'],
      [6, '#left'], [7, '#canvas-tools'], [8, '#canvas', [24, 80]], [9, '#right'], [10, '#history'], [11, '#console'],
    ]);
    await s.snap(app, 'screen-map');
  },
};

export default [roles, map];
