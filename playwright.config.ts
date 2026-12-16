import { defineConfig } from '@playwright/test';

/**
 * Browser journeys run against an already-running app: `npm run test:e2e` with
 * PLAYWRIGHT_BASE_URL pointing at it (defaults to the local preview server on 4173).
 * The system Chrome is used as the browser, so no download is needed in CI or here.
 */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 45_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  reporter: [['list']],
  use: {
    baseURL: process.env['PLAYWRIGHT_BASE_URL'] || 'http://localhost:4173',
    channel: 'chrome',
    headless: true,
    viewport: { width: 1440, height: 900 },
    trace: 'retain-on-failure',
  },
});
