// What the scenes of the docs' pictures share: the viewers that run.sh started,
// a stage that opens one of them in a theme, and the writers of pictures (WebP)
// and clips (WebM, VP9).
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { App } from '../../test/support/app.js';

export const SHOTS = 'docs/assets/shots';
export const CLIPS = 'docs/assets/clips';
export const VIEWPORT = { width: 1280, height: 800 };
const SCALE = 1.5; // device pixels per CSS pixel: sharp on a laptop, small as WebP

const env = (name) => {
  const v = process.env[`DOCS_SHOTS_${name.toUpperCase()}`];
  if (!v) throw new Error(`DOCS_SHOTS_${name.toUpperCase()} is not set: run scripts/docs-shots/run.sh`);
  return v;
};

/** The address of a viewer that run.sh started: northwind, modern, plain... */
export const viewer = (name) => env(name);

/** Runs a query in a viewer's console, as an application writes to the graph. */
export async function gremlin(name, query) {
  const res = await fetch(`${viewer(name)}/api/console`, { method: 'POST', body: JSON.stringify({ query }) });
  const out = await res.json();
  if (!res.ok) throw new Error(`${query}: ${out.error}`);
  return out.items;
}

/** Puts TinkerPop's "modern" graph back as it ships. */
export async function resetModern() {
  // Two steps: a graph with transactions refuses to drop an id and add it again in one.
  await gremlin('modern', 'g.V().drop().iterate()');
  await gremlin('modern', "g.io('data/tinkerpop-modern.kryo').read().iterate()");
}

/** Empties the plain server, and imports the shop of the third tutorial if asked. */
export async function resetPlain({ shop = false } = {}) {
  await gremlin('plain', 'g.V().drop().iterate()');
  if (!shop) return;
  const res = await fetch(`${viewer('plain')}/api/import`, { method: 'POST', body: readFileSync('docs/assets/files/shop.json') });
  if (!res.ok) throw new Error(`import: ${(await res.json()).error}`);
}

function ffmpeg(args, input) {
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...args], { input, maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(`ffmpeg ${args.join(' ')}: ${r.stderr}`);
}

/** Writes a PNG as WebP. */
export function webp(png, file) {
  ffmpeg(['-f', 'png_pipe', '-i', 'pipe:0', '-c:v', 'libwebp', '-quality', '84', '-compression_level', '6', file], png);
}

/**
 * One theme's run of a scene: it opens viewers in fresh browser contexts, takes
 * pictures, and records clips. Every picture is written as NAME-THEME.webp.
 */
export class Stage {
  constructor(browser, theme, written) {
    this.browser = browser;
    this.theme = theme;
    this.written = written;
    this.contexts = [];
  }

  /** Opens a viewer and waits for its graph; returns an App that drives it. */
  async open(name, { path = '/', empty = false, video = false, viewport = VIEWPORT, wait = true } = {}) {
    const context = await this.browser.newContext({
      viewport,
      deviceScaleFactor: video ? 1 : SCALE,
      colorScheme: this.theme,
      reducedMotion: 'no-preference',
    });
    this.contexts.push(context);
    const page = await context.newPage();
    const app = new App(page);
    app.started = Date.now();
    if (wait) await app.open(viewer(name) + path, { empty });
    else await page.goto(viewer(name) + path);
    return app;
  }

  /** Takes a picture of the page, or of a part of it (a locator or a clip box). */
  async snap(app, name, { of, clip, pad = 0, fit = false, until, toasts = false } = {}) {
    await app.page.waitForTimeout(250);
    if (!toasts) await app.page.locator('#toasts').evaluate((el) => { el.style.visibility = 'hidden'; });
    let box = clip;
    if (of) {
      const b = await (typeof of === 'string' ? app.page.locator(of) : of).boundingBox();
      if (!b) throw new Error(`${name}: nothing to take a picture of`);
      const vp = app.page.viewportSize();
      const x = Math.max(0, b.x - pad);
      const y = Math.max(0, b.y - pad);
      box = { x, y, width: Math.min(vp.width - x, b.width + 2 * pad), height: Math.min(vp.height - y, b.height + 2 * pad) };
      // A pane is as tall as the window: end the picture under the last thing in it.
      if (until) {
        const u = await app.page.locator(until).last().boundingBox();
        box.height = Math.min(box.height, Math.ceil(u.y + u.height - box.y + 14));
      }
      if (fit) {
        const bottom = await (typeof of === 'string' ? app.page.locator(of) : of).evaluate((el) => Math.max(
          ...[...el.querySelectorAll('*')].filter((c) => c.offsetParent || c.getClientRects().length).map((c) => c.getBoundingClientRect().bottom)));
        box.height = Math.min(box.height, Math.ceil(bottom - box.y + 14));
      }
    }
    const png = await app.page.screenshot(box ? { clip: box } : {});
    await app.page.locator('#toasts').evaluate((el) => { el.style.visibility = ''; });
    mkdirSync(SHOTS, { recursive: true });
    const file = `${SHOTS}/${name}-${this.theme}.webp`;
    webp(png, file);
    this.written.push(file);
  }

  /** Takes the search box with its list of hits. */
  async snapSearch(app, name) {
    const a = await app.search.boundingBox();
    const b = await app.hits.boundingBox();
    const x = Math.min(a.x, b.x) - 12;
    const right = Math.max(a.x + a.width, b.x + b.width) + 12;
    await this.snap(app, name, { clip: { x, y: 0, width: right - x, height: b.y + b.height + 12 } });
  }

  /** Takes a part of each of two pages, and puts them side by side in one picture. */
  async pair(left, right, name, of) {
    const dir = mkdtempSync('.build/docs-shots-pair-');
    for (const [i, app] of [left, right].entries()) {
      await app.page.waitForTimeout(250);
      const el = app.page.locator(of);
      const b = await el.boundingBox();
      const bottom = await el.evaluate((e) => Math.max(...[...e.querySelectorAll('*')].map((c) => c.getBoundingClientRect().bottom)));
      writeFileSync(`${dir}/${i}.png`, await app.page.screenshot({ clip: { ...b, height: Math.min(b.height, bottom - b.y + 14) } }));
    }
    mkdirSync(SHOTS, { recursive: true });
    const file = `${SHOTS}/${name}-${this.theme}.webp`;
    const gap = this.theme === 'dark' ? '0x0d1420' : '0xeaeef5';
    ffmpeg(['-i', `${dir}/0.png`, '-i', `${dir}/1.png`, '-filter_complex',
      `[0]pad=iw+36:ih:0:0:color=${gap}[a];[a][1]xstack=inputs=2:layout=0_0|w0_0:fill=${gap}`,
      '-c:v', 'libwebp', '-quality', '84', file]);
    rmSync(dir, { recursive: true, force: true });
    this.written.push(file);
  }

  /**
   * Starts recording app's page with Chrome's own screencast. Chrome sends a
   * frame each time the page changes; clip() turns them into a video.
   */
  async record(app) {
    const cdp = await app.page.context().newCDPSession(app.page);
    const frames = [];
    cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
      frames.push({ png: Buffer.from(data, 'base64'), at: metadata.timestamp });
      cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
    });
    const vp = app.page.viewportSize();
    await cdp.send('Page.startScreencast', { format: 'png', maxWidth: vp.width, maxHeight: vp.height, everyNthFrame: 1 });
    const cues = [];
    /** Notes a caption that shows from now until the next one: clip() writes them as WebVTT. */
    const say = (text) => { cues.push({ at: Date.now() / 1000, text }); };
    return { cdp, frames, cues, say };
  }

  /**
   * Ends a recording: writes NAME-THEME.webm, and its first frame as NAME-THEME.webp.
   * With themed false, NAME.webm and NAME.webp: for a clip made in one theme only.
   * With captions, also NAME.vtt: what the recording said with rec.say().
   */
  async clip(app, name, { cdp, frames, cues = [] }, { themed = true, captions = false } = {}) {
    await app.page.waitForTimeout(300);
    await cdp.send('Page.stopScreencast');
    if (frames.length < 2) throw new Error(`${name}: the screencast sent ${frames.length} frames`);
    // Chrome sends a frame only when the page changes: hold the last one until now,
    // so a quiet end is in the clip too.
    frames.push({ png: frames.at(-1).png, at: Date.now() / 1000 });
    const dir = mkdtempSync('.build/docs-shots-frames-');
    const list = [];
    frames.forEach((f, i) => {
      const file = `${i}.png`;
      writeFileSync(`${dir}/${file}`, f.png);
      const next = frames[i + 1]?.at ?? f.at + 0.5;
      list.push(`file '${file}'`, `duration ${Math.max(0.02, next - f.at).toFixed(3)}`);
    });
    list.push(`file '${frames.length - 1}.png'`); // the concat format needs the last one twice
    writeFileSync(`${dir}/frames.txt`, `ffconcat version 1.0\n${list.join('\n')}\n`);
    mkdirSync(CLIPS, { recursive: true });
    const base = themed ? `${CLIPS}/${name}-${this.theme}` : `${CLIPS}/${name}`;
    const out = `${base}.webm`;
    ffmpeg(['-f', 'concat', '-i', `${dir}/frames.txt`, '-vf', 'fps=25,format=yuv420p', '-an', '-c:v', 'libvpx-vp9',
      '-b:v', '0', '-crf', '38', '-row-mt', '1', '-deadline', 'good', '-cpu-used', '2', out]);
    webp(frames[0].png, `${base}.webp`);
    rmSync(dir, { recursive: true, force: true });
    this.written.push(out, `${base}.webp`);
    if (captions && cues.length) {
      // Times count from the first frame, which is the start of the clip.
      const start = frames[0].at;
      const end = frames.at(-1).at - start + 0.5;
      const time = (s) => new Date(Math.max(0, s) * 1000).toISOString().slice(11, 23);
      const text = cues.map((c, i) => `${i + 1}\n${time(c.at - start)} --> ${time((cues[i + 1]?.at ?? start + end) - start)}\n${c.text}\n`);
      writeFileSync(`${base}.vtt`, `WEBVTT\n\n${text.join('\n')}`);
      this.written.push(`${base}.vtt`);
    }
  }

  async close() {
    for (const c of this.contexts) await c.close().catch(() => {});
    this.contexts = [];
  }
}

/** Waits until the history lists n changes: the moment a change shows on screen. */
export async function seen(app, n) {
  await app.page.waitForFunction((count) => document.querySelectorAll('#history-list .entry').length >= count, n, { timeout: 15_000 });
}

/** Waits a moment, as a person would between two actions in a clip. */
export const beat = (app, ms = 700) => app.page.waitForTimeout(ms);

/** Moves the mouse to a vertex in steps, so a clip shows it travel there. */
export async function glide(app, name, steps = 18) {
  const [x, y] = await app.spot(name);
  await app.page.mouse.move(x, y, { steps });
}

/**
 * Puts numbered markers on parts of the page, for the reference's map of the
 * screen. Each is [number, selector, where], where is tl (the top left corner,
 * the default), bl (the bottom left corner), c (the middle) or [x, y] from the
 * top left corner.
 */
export async function mark(app, marks) {
  await app.page.evaluate((list) => {
    document.querySelector('#busy')?.style.setProperty('visibility', 'hidden');
    for (const [n, selector, where = 'tl'] of list) {
      const el = document.querySelector(selector);
      if (!el) throw new Error(`no ${selector}`);
      const r = el.getBoundingClientRect();
      const [x, y] = Array.isArray(where) ? [r.left + where[0], r.top + where[1]] : where === 'bl' ? [r.left + 4, r.bottom - 11] : where === 'c' ? [r.left + r.width / 2 - 11, r.top + r.height / 2 - 11] : [r.left - 9, r.top - 9];
      const m = document.createElement('div');
      m.textContent = String(n);
      Object.assign(m.style, {
        position: 'fixed', left: `${Math.max(2, x)}px`, top: `${Math.max(2, y)}px`, zIndex: 9999,
        width: '22px', height: '22px', borderRadius: '50%', display: 'grid', placeItems: 'center',
        background: '#ffb454', color: '#231402', font: '700 12px "Space Grotesk Variable", sans-serif',
        boxShadow: '0 0 0 3px rgba(15,27,47,.55)',
      });
      document.body.append(m);
    }
  }, marks);
}
