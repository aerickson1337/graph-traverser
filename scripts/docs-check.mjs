// Checks the docs beyond what Zensical's strict build checks:
//  - every picture and clip that a page shows is in docs/assets, in both
//    themes, and every one in docs/assets is shown by a page;
//  - every link and address in the built site/ leads to a file, also those in
//    raw HTML (cards, videos), which Zensical does not check.
//  - no page names a release by number, which would be old after the next one,
//    or shows {{ version }} as it is written.
// `make docs-check` runs it after the build; it needs nothing but Node.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';

const DOCS = 'docs';
const DIRS = ['assets/shots', 'assets/clips'];

function pages(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return pages(path);
    return name.endsWith('.md') || name.endsWith('.html') ? [path] : [];
  });
}

const used = new Map(); // file under docs/ -> the first page that shows it
for (const page of [...pages(DOCS), ...pages('docs-overrides')]) {
  const text = readFileSync(page, 'utf8');
  for (const [, file] of text.matchAll(/assets\/((?:shots|clips)\/[a-z0-9.-]+\.(?:webp|webm|json|vtt))/g)) {
    const key = `assets/${file}`;
    if (!used.has(key)) used.set(key, page);
  }
}

const problems = [];
const have = new Set(DIRS.flatMap((d) => readdirSync(join(DOCS, d)).map((f) => `${d}/${f}`)));
for (const [file, page] of used) {
  if (!have.has(file)) problems.push(`${page} shows ${file}, which is not there: run make docs-shots`);
  const twin = file.replace(/-(light|dark)\./, (_, t) => `-${t === 'light' ? 'dark' : 'light'}.`);
  if (twin !== file && !used.has(twin)) problems.push(`${page} shows ${file} but not ${twin}: show both themes`);
}
for (const file of have) {
  if (!used.has(file)) problems.push(`docs/${file} is on no page: remove its scene, or show it`);
}

for (const page of pages(DOCS)) {
  const text = readFileSync(page, 'utf8');
  const fixed = text.match(/graph-traverser[:_@]v?\d+\.\d+[\d.]*/);
  if (fixed) problems.push(`${page} names the release ${fixed[0]}: write {{ version }}, {{ number }} or {{ minor }}`);
  const go = text.match(/\bgo1\.\d+\.\d+/);
  if (go) problems.push(`${page} names ${go[0]}: write go{{ go_version }}`);
  // The page about the docs shows how to write them.
  if (/\{\{ (?:version|number|minor|go_version) \}\}/.test(text) && !/^render_macros: true$/m.test(text) && !page.endsWith('building-the-docs.md')) {
    problems.push(`${page} uses {{ version }} but does not say render_macros: true`);
  }
}

// The built site: links between pages, and the addresses of pictures, clips and
// scripts. 404.html is left out: its addresses start at the site's root path.
let links = 0;
for (const page of pages('site').filter((p) => p.endsWith('.html') && !p.endsWith('404.html'))) {
  const text = readFileSync(page, 'utf8');
  for (const [, url] of text.matchAll(/(?:href|src|poster)="([^"#?]+)/g)) {
    if (/^(?:[a-z]+:|\/\/)/.test(url)) continue;
    links++;
    let target = normalize(join(dirname(page), decodeURIComponent(url)));
    if (existsSync(target) && statSync(target).isDirectory()) target = join(target, 'index.html');
    if (!existsSync(target)) problems.push(`${page} links to ${url}, which is not in the site`);
  }
}
console.log(`${links} links and addresses in the built site`);

for (const p of problems) console.error(p);
console.log(`${used.size} pictures and clips on the pages, ${have.size} in docs/assets: ${problems.length ? `${problems.length} problems` : 'ok'}`);
process.exit(problems.length ? 1 : 0);
