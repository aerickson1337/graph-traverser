// For development only: the binary serves web/ as it is, without a build.
//   npm run dev   serves web/ with live reload, and sends API calls to a running viewer
//   npm test      unit tests
import { defineConfig } from 'vitest/config';

const api = process.env.GRAPH_TRAVERSER_DEV ?? 'http://localhost:8183';

export default defineConfig({
  root: 'web',
  server: { port: 5183, proxy: { '/api': api } },
  // The vendored files are classic scripts that Vite has nothing to do for.
  optimizeDeps: { noDiscovery: true },
  test: {
    root: '.',
    include: ['test/unit/**/*.test.js'],
    environment: 'happy-dom',
    coverage: { include: ['web/js/**/*.js'], reporter: ['text', 'html'], reportsDirectory: 'coverage' },
  },
});
