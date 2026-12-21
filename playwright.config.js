import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'test',
  outputDir: 'test-results',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  forbidOnly: Boolean(process.env.CI),
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  // One at a time: two browsers with large graphs go over the 3 GB this may use.
  workers: 1,
  use: {
    viewport: { width: 1300, height: 800 },
    channel: process.env.CHROME_PATH ? undefined : 'chrome',
    // A name that is not localhost, over plain http, is how people reach this on
    // a LAN. Browsers hold back some features there, such as navigator.clipboard.
    launchOptions: { executablePath: process.env.CHROME_PATH, args: ['--no-sandbox', '--host-resolver-rules=MAP gt.test 127.0.0.1'] },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'ui', testMatch: 'ui/**/*.spec.js' },
    { name: 'e2e', testMatch: 'e2e/**/*.spec.js' },
    { name: 'docs', testMatch: 'docs/**/*.spec.js' },
  ],
});
