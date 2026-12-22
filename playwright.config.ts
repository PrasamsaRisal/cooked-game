import { defineConfig, devices } from '@playwright/test';

const PORT = 5176;
const BASE_URL = `http://127.0.0.1:${PORT}`;

/**
 * Browser E2E suite. Runs against its own fresh Vite dev server (port 5176) so it
 * never collides with `npm run dev` on 5173 or stale servers, and uses the dev-only
 * `window.__cookedState` + `?speed=` fast-forward hooks to play all 7 days.
 *
 *   npm run test:e2e              # headless
 *   npm run test:e2e -- --headed  # watch it play
 *   npx playwright show-report    # open the HTML report after a failure
 */
export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 180_000,
  expect: { timeout: 10_000 },
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'desktop',
      testMatch: '**/play.e2e.ts',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 860 } },
    },
    {
      name: 'mobile',
      use: { ...devices['Pixel 7'] },
      testMatch: '**/mobile.e2e.ts',
    },
    {
      // Design verification loop: 4 themes × (390×844 mobile + 1280×800 desktop).
      // Writes screenshots to ./screenshots and fails on console/page errors or
      // failed requests. Run with `npm run test:visual`.
      name: 'visual',
      testMatch: '**/visual.e2e.ts',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: {
    command: `npm run dev -- --port ${PORT} --strictPort`,
    url: BASE_URL,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
