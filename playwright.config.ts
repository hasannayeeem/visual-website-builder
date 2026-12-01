import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.PORT ?? 3100);
const isCI = Boolean(process.env.CI);

// E2E always runs against a production build (SPEC §14.1).
// `npm run verify` builds once and sets PW_SKIP_BUILD=1 to avoid a second build.
const serverCommand = process.env.PW_SKIP_BUILD
  ? `npm run start -- --port ${PORT}`
  : `npm run build && npm run start -- --port ${PORT}`;

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: isCI ? 2 : undefined,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'on-first-retry',
  },
  // NFR-6: Chromium (also covers Edge), Firefox, WebKit.
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
  ],
  webServer: {
    command: serverCommand,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !isCI,
    timeout: 180_000,
  },
});
