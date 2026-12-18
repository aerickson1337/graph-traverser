// The UI is built into web/dist, which is committed: `go build` and `go install`
// need no Node, and the binary embeds what was reviewed.
//   npm run build   builds web/dist (make web)
//   npm run dev     serves web/ with live reload, and sends API calls to a running viewer
//   npm test        unit tests
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

const api = process.env['GRAPH_TRAVERSER_DEV'] ?? 'http://localhost:8183';

interface Manifest { name: string; version: string; dependencies?: Record<string, string> }

/**
 * Writes licenses.txt: the license of every package in "dependencies", and of
 * theirs, which have to come with every copy. Vite's own list leaves out what
 * CSS brings in, such as the fonts.
 */
function licenses(): Plugin {
  return {
    name: 'licenses',
    apply: 'build',
    generateBundle() {
      const seen = new Map<string, string>();
      // Where Node would find a package, looking up from a directory. Not every package exports its package.json.
      const find = (name: string, from: string): string => {
        const dir = join(from, 'node_modules', name);
        if (existsSync(join(dir, 'package.json'))) return dir;
        if (dirname(from) === from) throw new Error(`cannot find ${name}`);
        return find(name, dirname(from));
      };
      const visit = (name: string, from: string) => {
        const dir = find(name, from);
        const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as Manifest;
        const id = `${pkg.name}@${pkg.version}`; // two versions of one package each have their license
        if (seen.has(id)) return;
        const texts = readdirSync(dir).filter((f) => /^(licen[cs]e|copying|notice)(\.(md|txt))?$/i.test(f)).sort()
          .map((f) => `== ${pkg.name} ${pkg.version}: ${f}\n\n${readFileSync(join(dir, f), 'utf8').trim()}\n`);
        if (!texts.length) throw new Error(`${pkg.name} has no license file`);
        seen.set(id, texts.join('\n'));
        for (const dep of Object.keys(pkg.dependencies ?? {})) visit(dep, dir);
      };
      const root = import.meta.dirname;
      for (const dep of Object.keys((JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as Manifest).dependencies ?? {})) visit(dep, root);
      const all = [...seen.keys()].sort().map((name) => seen.get(name));
      this.emitFile({ type: 'asset', fileName: 'licenses.txt', source: `The libraries and fonts built into the browser UI\n\n${all.join('\n')}` });
    },
  };
}

export default defineConfig({
  root: 'web',
  base: './', // each graph of the demo has a path of its own
  plugins: [licenses()],
  server: { port: 5183, proxy: { '/api': api } },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2024',
    // Cytoscape is most of both the page and the layout worker, which cannot share it.
    chunkSizeWarningLimit: 700,
    reportCompressedSize: false,
    // Every file a file of its own: the CSP allows no data: URLs, as for small fonts.
    assetsInlineLimit: 0,
  },
  test: {
    root: '.',
    include: ['test/unit/**/*.test.ts'],
    environment: 'happy-dom',
    coverage: { include: ['web/src/**/*.ts'], reporter: ['text', 'html'], reportsDirectory: 'coverage' },
  },
});
