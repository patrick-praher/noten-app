import { defineConfig } from '@playwright/test';

/**
 * Checks of the production build on tablet and phone sizes: installable PWA, offline app shell,
 * languages, touch targets. The API answers come from a recording (quality/fixtures), so no
 * backend is needed. Build first: npm run build && npm run e2e
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never', outputFolder: '../playwright-report' }]] : 'list',
  outputDir: '../test-results',
  use: {
    baseURL: 'http://localhost:4300',
    channel: 'chrome', // the installed Chrome: no browser download, and the Android tablets run Chrome too
    locale: 'de-AT',
    hasTouch: true,
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'tablet landscape', testIgnore: /phone\.spec/, use: { viewport: { width: 1280, height: 800 } } },
    { name: 'tablet portrait', testIgnore: /phone\.spec/, use: { viewport: { width: 800, height: 1280 } } },
    // CSS viewport of a Fairphone 5 and similar phones
    { name: 'phone', testMatch: /phone\.spec/, use: { viewport: { width: 412, height: 915 }, isMobile: true } },
  ],
  webServer: {
    command: 'node quality/serve.mjs --fixtures quality/fixtures/api.json',
    cwd: '..',
    url: 'http://localhost:4300',
    reuseExistingServer: !process.env['CI'],
  },
});
