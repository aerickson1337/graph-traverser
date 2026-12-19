// Takes the docs' pictures and clips, each scene in the light and the dark theme.
// Run it through run.sh, which starts the databases and the viewers it needs.
//
//   node scripts/docs-shots/shots.mjs [part of a scene's name...]
//
// A run of every scene also removes the pictures and clips that no scene made
// any more, so docs/assets/shots and docs/assets/clips hold exactly what the
// scenes make.
import { readdirSync, rmSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { CLIPS, SHOTS, Stage } from './lib.mjs';
import data from './scenes/data.mjs';
import debug from './scenes/debug.mjs';
import edit from './scenes/edit.mjs';
import explore from './scenes/explore.mjs';
import home from './scenes/home.mjs';
import screen from './scenes/screen.mjs';
import tutorials from './scenes/tutorials.mjs';

const scenes = [...home, ...tutorials, ...debug, ...explore, ...edit, ...data, ...screen];
const wanted = process.argv.slice(2);
const chosen = scenes.filter((s) => !wanted.length || wanted.some((w) => s.name.includes(w)));
if (!chosen.length) {
  console.error(`No scene matches ${wanted.join(' ')}. Scenes: ${scenes.map((s) => s.name).join(', ')}`);
  process.exit(1);
}

const browser = await chromium.launch({
  channel: process.env.CHROME_PATH ? undefined : 'chrome',
  executablePath: process.env.CHROME_PATH,
  args: ['--no-sandbox', '--hide-scrollbars'],
});
const written = [];
let failed = false;
for (const scene of chosen) {
  for (const theme of scene.themes ?? ['light', 'dark']) {
    const stage = new Stage(browser, theme, written);
    const t = Date.now();
    try {
      await scene.run(stage);
      console.log(`ok    ${scene.name} (${theme}, ${((Date.now() - t) / 1000).toFixed(1)} s)`);
    } catch (e) {
      failed = true;
      console.error(`FAIL  ${scene.name} (${theme}): ${e.stack}`);
    } finally {
      await stage.close();
    }
  }
}
await browser.close();

if (!wanted.length && !failed) {
  const keep = new Set(written);
  for (const dir of [SHOTS, CLIPS]) {
    for (const f of readdirSync(dir)) {
      if (!keep.has(`${dir}/${f}`)) {
        rmSync(`${dir}/${f}`);
        console.log(`gone  ${dir}/${f}`);
      }
    }
  }
}
console.log(`${written.length} files written`);
process.exit(failed ? 1 : 0);
