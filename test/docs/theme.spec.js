// The built documentation site in both themes: nothing keeps the colours of the other
// one, all text can be read, and pictures and clips are those of the theme in use.
// make docs-check runs it after the build.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { expect, test as base } from '@playwright/test';

const SITE = new URL('../../site/', import.meta.url).pathname;
const BASE = '/graph-traverser/'; // site_url's path, which the 404 page's addresses start with
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.webp': 'image/webp', '.webm': 'video/webm', '.woff2': 'font/woff2' };

const test = base.extend({
  site: [async ({}, use) => { // eslint-disable-line no-empty-pattern -- Playwright reads the fixtures from the braces
    const server = createServer(async (req, res) => {
      let path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(BASE, '/');
      if (path.endsWith('/')) path += 'index.html';
      try {
        const body = await readFile(join(SITE, path));
        res.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream' }).end(body);
      } catch { res.writeHead(404).end(); }
    });
    await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
    await use(`http://127.0.0.1:${server.address().port}${BASE}`);
    server.closeAllConnections();
    server.close();
  }, { scope: 'worker' }],
});

/** Runs in the page: what does not fit the theme, in words. */
function misfits(theme) {
  const canvas = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  // Any CSS colour as [r, g, b, a], painted, since computed colours come in many forms.
  const rgba = (css) => { canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = css; canvas.fillRect(0, 0, 1, 1); const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data; return [r, g, b, a / 255]; };
  const over = (top, under) => top.slice(0, 3).map((c, i) => c * top[3] + under[i] * (1 - top[3]));
  const light = (c) => { const [r, g, b] = c.map((x) => { const v = x / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  const contrast = (a, b) => { const [x, y] = [light(a), light(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const behind = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) { const c = rgba(getComputedStyle(e).backgroundColor); if (c[3] > 0) layers.push(c); if (c[3] === 1) break; }
    return layers.reduceRight((under, top) => over(top, under), theme === 'dark' ? [13, 20, 32] : [255, 255, 255]);
  };
  const seen = (el) => el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && el.getBoundingClientRect().width > 1;
  const name = (el) => `${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).join('.')}` : ''}`;
  const out = new Set();
  for (const el of document.body.querySelectorAll('*')) {
    if (!seen(el) || el.closest('svg, video, .gt-stage__frame')) continue;
    const box = el.getBoundingClientRect();
    const own = rgba(getComputedStyle(el).backgroundColor);
    if (box.width * box.height > 20_000 && own[3] > 0.5 && (light(behind(el)) > 0.4) !== (theme === 'light')) out.add(`${name(el)} has a ${theme === 'light' ? 'dark' : 'light'} background`);
    const text = [...el.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE).map((n) => n.data.trim()).join(' ').trim();
    if (!text) continue;
    const style = getComputedStyle(el);
    const ground = behind(el);
    const ratio = contrast(over(rgba(style.color), ground), ground);
    if (ratio < 3) out.add(`${name(el)} "${text.slice(0, 40)}" has a contrast of ${ratio.toFixed(1)}`);
  }
  const other = theme === 'light' ? 'dark' : 'light';
  for (const el of document.querySelectorAll('img, video')) {
    const from = el.currentSrc || el.src || el.poster || '';
    if (seen(el) && from.includes(`-${other}.`)) out.add(`${from.split('/').pop()} is shown`);
  }
  return [...out];
}

const PAGES = ['', '404.html', 'tutorials/', 'tutorials/first-look/', 'how-to/', 'how-to/install/', 'how-to/watch-app/', 'reference/keyboard/', 'reference/limits/', 'explanation/', 'about/style/'];

for (const theme of ['light', 'dark']) {
  test(`every page is ${theme} in the ${theme} theme, and can be read`, async ({ browser, site }) => {
    const context = await browser.newContext({ colorScheme: theme, reducedMotion: 'reduce', viewport: { width: 1300, height: 900 } });
    const page = await context.newPage();
    const found = {};
    for (const path of PAGES) {
      await page.goto(site + path);
      await expect(page.locator('body')).toHaveAttribute('data-md-color-scheme', theme === 'dark' ? 'slate' : 'default');
      const wrong = await page.evaluate(misfits, theme);
      if (wrong.length) found[path || 'home'] = wrong;
    }
    await context.close();
    expect(found).toEqual({});
  });
}

test('the home page follows a switch of the theme while it is open', async ({ browser, site }) => {
  const context = await browser.newContext({ colorScheme: 'light', viewport: { width: 1300, height: 900 } });
  const page = await context.newPage();
  await page.goto(site);
  const clip = page.locator('[data-stage] video').first();
  await expect(clip).toHaveAttribute('src', /hero-light/);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect(clip).toHaveAttribute('src', /hero-dark/);
  await page.waitForTimeout(500); // colours change gently
  expect(await page.evaluate(misfits, 'dark')).toEqual([]);
  await context.close();
});
