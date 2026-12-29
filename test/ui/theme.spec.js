// The colors of the site that the viewer is part of. What the server puts in the page, internal/server/theme_test.go checks.
import { expect, people, ui } from '../support/ui.js';

const nodeColor = (app, name) => app.page.evaluate((n) => document.querySelector('#canvas')._cyreg.cy.nodes().filter((v) => v.data('text') === n).style('background-color'), name);
const edgeColor = (app) => app.page.evaluate(() => document.querySelector('#canvas')._cyreg.cy.edges()[0].style('line-color'));

const dress = (page) => page.replace('<html ', '<html data-only="dark" ').replace('</head>', '<style>:root[data-theme=dark]{--panel:#112211;--wire:#445566;}</style></head>');

ui('a site with one look has it for everyone, on the canvas too', { ...people(), info: { colors: { team: '#12ab34' } }, dress, open: false }, async (app, { port }) => {
  await app.page.emulateMedia({ colorScheme: 'light' });
  await app.page.addInitScript(() => localStorage.setItem('gt.theme', 'light')); // from before the site had a theme
  await app.open(`http://gt.test:${port}`);
  await expect(app.page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(app.page.locator('#theme')).toBeHidden();
  await expect(app.page.locator('#left')).toHaveCSS('background-color', 'rgb(17, 34, 17)');
  expect(await edgeColor(app)).toBe('rgb(68,85,102)');
  expect(await nodeColor(app, 'Core')).toBe('rgb(18,171,52)');
});

ui('a label keeps the color it was given when the theme changes', { ...people(), info: { colors: { team: '#12ab34' } } }, async (app) => {
  const ada = await nodeColor(app, 'Ada');
  await app.page.locator('#theme').click();
  await expect.poll(() => nodeColor(app, 'Ada')).not.toBe(ada);
  expect(await nodeColor(app, 'Core')).toBe('rgb(18,171,52)');
});
