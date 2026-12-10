import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page } from '@playwright/test';

export const STORAGE_KEY = 'aiwb:document';

/** A valid stored envelope: one section with a heading and a text. */
export const SEEDED_DOCUMENT = {
  schemaVersion: 1,
  savedAt: '2026-12-07T00:00:00.000Z',
  document: {
    page: { title: 'Seeded page', description: '', lang: 'en' },
    rootIds: ['s1', 's2'],
    nodes: {
      s1: {
        id: 's1',
        type: 'section',
        children: ['h1', 't1'],
        props: {
          direction: 'column',
          gap: { value: 16, unit: 'px' },
          alignItems: 'stretch',
          justifyContent: 'start',
          style: {
            padding: side(24),
            margin: side(0),
          },
        },
      },
      s2: {
        id: 's2',
        type: 'section',
        children: [],
        props: {
          direction: 'column',
          gap: { value: 16, unit: 'px' },
          alignItems: 'stretch',
          justifyContent: 'start',
          style: { padding: side(24), margin: side(0) },
        },
      },
      h1: {
        id: 'h1',
        type: 'heading',
        props: { text: 'Welcome', level: 2, style: { padding: side(0), margin: side(0, 12) } },
      },
      t1: {
        id: 't1',
        type: 'text',
        props: {
          text: 'Hello world',
          style: { lineHeight: 1.5, padding: side(0), margin: side(0, 12) },
        },
      },
    },
  },
};

function side(value: number, bottom = value) {
  return {
    top: { value, unit: 'px' },
    right: { value, unit: 'px' },
    bottom: { value: bottom, unit: 'px' },
    left: { value, unit: 'px' },
  };
}

/** Seeds localStorage once per test (not again on reload) before the app starts. */
export async function seedStorage(page: Page, value: string): Promise<void> {
  await page.addInitScript(
    ([key, raw]) => {
      if (window.sessionStorage.getItem('aiwb:e2e-seeded')) return;
      window.localStorage.setItem(key, raw);
      window.sessionStorage.setItem('aiwb:e2e-seeded', '1');
    },
    [STORAGE_KEY, value] as const,
  );
}

export async function openEditor(page: Page): Promise<Locator> {
  await page.goto('/');
  const canvas = page.getByRole('region', { name: 'Canvas' });
  await expect(canvas).toBeVisible();
  return canvas;
}

/** The select target of a node (role=button inside its frame). */
export const selectTarget = (canvas: Locator, nodeId: string) =>
  canvas.locator(`[data-node-id="${nodeId}"] [data-select-target]`).first();

/** Node IDs in document order within a section. */
export async function childIds(canvas: Locator, sectionId: string): Promise<string[]> {
  return canvas
    .locator(`[data-node-id="${sectionId}"] section > [data-node-id]`)
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-node-id') ?? ''));
}

/**
 * The editor's status bar. Scoped to the footer because dnd-kit always renders its own hidden
 * role="status" live region (P6), so an unscoped getByRole('status') is ambiguous.
 */
export const statusBar = (page: Page): Locator => page.getByRole('contentinfo').getByRole('status');

export async function waitForSaved(page: Page): Promise<void> {
  await expect(statusBar(page)).toHaveText('All changes saved');
}

/**
 * Picks up the node whose drag handle is named "Drag <name>" with the keyboard, and returns only
 * once the drag is listening for keys.
 *
 * dnd-kit's KeyboardSensor announces the pick-up synchronously (our "current position" message)
 * and attaches its keydown listener afterwards, in a `setTimeout(0)`. A key pressed in between is
 * lost. That happened intermittently under the load of a full parallel run.
 *
 * Awaiting a `setTimeout(0)` of our own in the page is an ordering barrier, not a sleep. HTML
 * runs timers with an equal or smaller delay in the order they were scheduled, and the sensor's
 * timer is scheduled before the announcement renders. So our timer fires after the listener is
 * attached.
 */
export async function keyboardPickUp(page: Page, name: string): Promise<void> {
  await page.getByRole('button', { name: `Drag ${name}` }).focus();
  await page.keyboard.press('Space');
  await expect(page.getByTestId('dnd-live-region')).toContainText('current position');
  await page.evaluate(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
}

/**
 * The open confirmation dialog, returned only once its opening animation has finished.
 *
 * An AntD dialog opens in phases: for a few frames ("prepare", "start") it sits invisible but
 * static at its final position, then a zoom animation scales it from about 0.2 back to full size.
 * Playwright's stability and hit-target checks can pass during the static frames. If the zoom
 * starts before the click is delivered, the button has shrunk away from the click point, the click
 * lands on the dialog wrapper and the dialog stays open. That was the intermittent Firefox import
 * failure (P10 follow-up; reproduced 5/5 by clicking just after the zoom starts). The `ant-zoom`
 * classes are removed when the animation ends, so this waits for a state, not for a time.
 */
export async function openedDialog(page: Page): Promise<Locator> {
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog).not.toHaveClass(/\bant-zoom/);
  return dialog;
}

/**
 * @axe-core/playwright@4.14.1 ships its own playwright-core (^1.63) while @playwright/test is
 * pinned to 1.57.0 for macOS 13 (ADR-011), so its Page *type* differs from ours. The runtime API
 * it uses is compatible; only the type is cast (same cast as `a11y-smoke.spec.ts`, P5).
 */
type AxePage = ConstructorParameters<typeof AxeBuilder>[0]['page'];

/** Waits until CSS transitions and animations have finished, so axe measures settled UI. */
export const settled = (page: Page) =>
  page.waitForFunction(() => document.getAnimations().length === 0);

/**
 * NFR-4: serious and critical axe violations, formatted for a readable `toEqual([])` failure.
 * `include` scopes the scan (CSS selector); the default is the whole page.
 */
export async function seriousOrCritical(page: Page, include?: string): Promise<string[]> {
  await settled(page);
  let builder = new AxeBuilder({ page: page as unknown as AxePage });
  if (include) builder = builder.include(include);
  return (await builder.analyze()).violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).join('; ')}`);
}

/**
 * NFR-11 request recorder (PLAN P10-D5). It only *observes* `request` events: nothing is routed,
 * blocked or suppressed, so it cannot hide a request.
 *
 * Classification, once `startJourney()` marks the end of the initial load:
 * - **user-configured**: the URL is exactly a document Image `src` the author entered
 * - **app-generated**: any other request after the initial load (same origin or not), and any
 *   request to another origin during the load
 */
export function recordRequests(page: Page, appOrigin: string, userImageUrls: string[] = []) {
  const all: { url: string; journey: boolean }[] = [];
  let journey = false;
  page.on('request', (request) => all.push({ url: request.url(), journey }));
  const userConfigured = (url: string) => userImageUrls.includes(url);
  const isAppOrigin = (url: string) => {
    try {
      return new URL(url).origin === appOrigin;
    } catch {
      return false;
    }
  };
  return {
    all,
    startJourney: () => {
      journey = true;
    },
    appGenerated: () =>
      all
        .filter((r) => !userConfigured(r.url) && (r.journey || !isAppOrigin(r.url)))
        .map((r) => r.url),
    userConfigured: () => all.filter((r) => userConfigured(r.url)).map((r) => r.url),
    otherOrigins: () => all.filter((r) => !isAppOrigin(r.url)).map((r) => r.url),
  };
}
