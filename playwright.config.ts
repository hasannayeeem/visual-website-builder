import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.PORT ?? 3100);
const isCI = Boolean(process.env.CI);
const DEFAULT_VIEWPORT = { width: 1920, height: 1080 };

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
  // 1920 × 1080 (approved P7-D8): the 1280 px Desktop frame (SPEC §10.2) plus both side panels
  // (220 + 320) and the work-area padding need ~1870 px, so specs run at 100% canvas scale
  // (P7-D9 auto-fit). Scaled and narrower windows (1440, 1280, 1024) are covered in
  // responsive-preview.spec.ts, canvas-fit.spec.ts and editor-layout.spec.ts.
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: DEFAULT_VIEWPORT } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'], viewport: DEFAULT_VIEWPORT } },
    { name: 'webkit', use: { ...devices['Desktop Safari'], viewport: DEFAULT_VIEWPORT } },
  ],
  webServer: {
    command: serverCommand,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: !isCI,
    timeout: 180_000,
  },
});
