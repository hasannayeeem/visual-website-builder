import { defineConfig, devices } from '@playwright/test';

const PORT = Number(process.env.PORT ?? 3100);
const isCI = Boolean(process.env.CI);
const DEFAULT_VIEWPORT = { width: 1920, height: 1080 };

// E2E always runs against a production build (SPEC §14.1).
// `npm run verify` builds once and sets PW_SKIP_BUILD=1 to avoid a second build.
const serverCommand = process.env.PW_SKIP_BUILD
  ? `npm run start -- --port ${PORT}`
  : `npm run build && npm run start -- --port ${PORT}`;

/**
 * Deployed-site verification only (PLAN P11, approved): `PLAYWRIGHT_BASE_URL=https://… npx playwright
 * test <specs>` runs against an already-running deployment, so no local server is started. Unset
 * (the default), everything is exactly as before. The value must be an absolute http(s) URL without
 * credentials; anything else stops the run instead of silently testing the wrong target.
 */
function externalBaseURL(value: string | undefined): string | undefined {
  if (value === undefined || value === '') return undefined;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`PLAYWRIGHT_BASE_URL is not a valid URL: ${value}`);
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`PLAYWRIGHT_BASE_URL must use http or https: ${value}`);
  }
  if (url.username || url.password) {
    throw new Error('PLAYWRIGHT_BASE_URL must not contain credentials');
  }
  return url.origin;
}
const EXTERNAL_BASE_URL = externalBaseURL(process.env.PLAYWRIGHT_BASE_URL);

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: isCI ? 2 : undefined,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: EXTERNAL_BASE_URL ?? `http://localhost:${PORT}`,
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
  webServer: EXTERNAL_BASE_URL
    ? undefined
    : {
        command: serverCommand,
        url: `http://localhost:${PORT}`,
        reuseExistingServer: !isCI,
        timeout: 180_000,
      },
});
