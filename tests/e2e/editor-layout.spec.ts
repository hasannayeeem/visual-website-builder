import { expect, test, type Locator, type Page } from '@playwright/test';
import { SEEDED_DOCUMENT, openEditor, seedStorage, statusBar } from './fixtures';

/**
 * Header, toolbar and footer layout (P7 manual-review regression). These assert real geometry
 * and hit-testing, not DOM presence: each control must lie inside the viewport and the header,
 * and be the top-most element at its centre and corners (nothing clipped or painted over it).
 */
const VIEWPORTS = [
  { width: 1920, height: 1080, editRows: 1 },
  { width: 1440, height: 900, editRows: 1 },
  { width: 1280, height: 720, editRows: 1 },
  // Narrower than the compact single row (~1120 px): whole groups wrap to a second row.
  { width: 1024, height: 768, editRows: 2 },
];

test.beforeEach(async ({ page }) => {
  await seedStorage(page, JSON.stringify(SEEDED_DOCUMENT));
});

const header = (page: Page) => page.getByRole('banner');
const footer = (page: Page) => page.getByRole('contentinfo');
const title = (page: Page) =>
  page.getByRole('heading', { level: 1, name: 'AI-Assisted Website Builder' });
/** Every operable control in a header toolbar: buttons and the (label-wrapped) radios. */
const controls = (toolbar: Locator) => toolbar.locator('button, label:has(input[type="radio"])');

type Box = { top: number; bottom: number; left: number; right: number };

async function box(locator: Locator): Promise<Box> {
  return locator.evaluate((element) => {
    const { top, bottom, left, right } = element.getBoundingClientRect();
    return { top, bottom, left, right };
  });
}

/** Points (inset 3 px from each corner, plus the centre) whose top-most element is not `element`. */
async function obscuredPoints(locator: Locator): Promise<string[]> {
  return locator.evaluate((element) => {
    const r = element.getBoundingClientRect();
    const points: [number, number][] = [
      [r.left + 3, r.top + 3],
      [r.right - 3, r.top + 3],
      [r.left + 3, r.bottom - 3],
      [r.right - 3, r.bottom - 3],
      [(r.left + r.right) / 2, (r.top + r.bottom) / 2],
    ];
    return points
      .filter(([x, y]) => {
        const hit = document.elementFromPoint(x, y);
        return !hit || !(element === hit || element.contains(hit));
      })
      .map(([x, y]) => `${Math.round(x)},${Math.round(y)}`);
  });
}

async function expectFullyVisible(locator: Locator, within: Box, viewport: Box, name: string) {
  const b = await box(locator);
  const where = `${name} at ${JSON.stringify(b)}`;
  expect(b.top, where).toBeGreaterThanOrEqual(Math.max(within.top, viewport.top) - 0.5);
  expect(b.bottom, where).toBeLessThanOrEqual(Math.min(within.bottom, viewport.bottom) + 0.5);
  expect(b.left, where).toBeGreaterThanOrEqual(Math.max(within.left, viewport.left) - 0.5);
  expect(b.right, where).toBeLessThanOrEqual(Math.min(within.right, viewport.right) + 0.5);
  expect(await obscuredPoints(locator), `${where} is painted over`).toEqual([]);
}

async function expectHeaderIntact(page: Page, toolbarName: string, expectedRows = 1) {
  const viewport = page.viewportSize()!; // set by test.use for every test in this file
  const screen = { top: 0, left: 0, bottom: viewport.height, right: viewport.width };
  // A hover tooltip legitimately overlays its neighbours: measure with the pointer elsewhere.
  await page.mouse.move(viewport.width / 2, viewport.height / 2);
  await expect(page.getByRole('tooltip')).toHaveCount(0);
  const headerBox = await box(header(page));
  const toolbar = page.getByRole('toolbar', { name: toolbarName });
  await expect(toolbar).toBeVisible();

  await expectFullyVisible(title(page), headerBox, screen, 'title');
  const items = await controls(toolbar).all();
  expect(items.length).toBeGreaterThan(2);
  const rows = new Map<number, number[]>();
  for (const item of items) {
    const name =
      (await item.getAttribute('aria-label')) ?? (await item.innerText()).trim() ?? 'control';
    await expectFullyVisible(item, headerBox, screen, `"${name}"`);
    const b = await box(item);
    const centre = (b.top + b.bottom) / 2;
    const row = [...rows.keys()].find((key) => Math.abs(key - centre) < 8) ?? centre;
    rows.set(row, [...(rows.get(row) ?? []), centre]);
  }
  // Controls that share a row share its vertical centre (no misaligned control heights).
  for (const centres of rows.values()) {
    expect(Math.max(...centres) - Math.min(...centres)).toBeLessThanOrEqual(1);
  }
  expect(rows.size, `toolbar rows in ${toolbarName}`).toBe(expectedRows);
  // The title lines up with the controls of its (first) row; on one row that row is centred in
  // the header.
  const titleBox = await box(title(page));
  const titleCentre = (titleBox.top + titleBox.bottom) / 2;
  const firstRow = Math.min(...rows.keys());
  expect(Math.abs(titleCentre - firstRow)).toBeLessThanOrEqual(1);
  if (expectedRows === 1) {
    const headerCentre = (headerBox.top + headerBox.bottom) / 2;
    expect(Math.abs(titleCentre - headerCentre)).toBeLessThanOrEqual(1);
  }

  // Groups: start (title, history, node actions) | centre (width) | end. On a single row the
  // width selector is centred in the header and the groups don't overlap.
  if (expectedRows === 1) {
    const selector = await box(toolbar.getByRole('radiogroup', { name: 'Preview width' }));
    const middle = (headerBox.left + headerBox.right) / 2;
    expect(Math.abs((selector.left + selector.right) / 2 - middle)).toBeLessThanOrEqual(1);
    for (const item of await toolbar.locator('[data-header-group="start"] > *').all()) {
      expect((await box(item)).right).toBeLessThanOrEqual(selector.left - 8);
    }
    for (const item of await toolbar.locator('[data-header-group="end"] button').all()) {
      expect((await box(item)).left).toBeGreaterThanOrEqual(selector.right + 8);
    }
  }
  // No page-level horizontal overflow at any supported width.
  const pageWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(pageWidth).toBeLessThanOrEqual(viewport.width);

  // The header grows with wrapped rows instead of overlapping the editor below it.
  const work = await box(page.getByRole('main', { name: 'Editor' }));
  expect(work.top).toBeGreaterThanOrEqual(headerBox.bottom - 0.5);
}

async function expectFooterIntact(page: Page) {
  const viewport = page.viewportSize()!; // set by test.use for every test in this file
  const screen = { top: 0, left: 0, bottom: viewport.height, right: viewport.width };
  const footerBox = await box(footer(page));
  expect(footerBox.bottom).toBeLessThanOrEqual(viewport.height + 0.5);
  await expect(statusBar(page)).toHaveText('All changes saved');
  await expectFullyVisible(statusBar(page).locator('span'), footerBox, screen, 'save status');
  // The page itself never scrolls: header + work area + footer fit in 100vh.
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  expect(height).toBeLessThanOrEqual(viewport.height);
}

for (const viewport of VIEWPORTS) {
  test.describe(`header, toolbar and footer at ${viewport.width} × ${viewport.height}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test('edit mode: every toolbar control and the save status are fully visible', async ({
      page,
    }) => {
      const canvas = await openEditor(page);
      await expectHeaderIntact(page, 'Editor actions', viewport.editRows);
      await expectFooterIntact(page);

      // The controls are operable with a real pointer click: add a node, then Undo it.
      const before = await canvas.getByTestId('canvas-node').count();
      await page.getByRole('button', { name: 'Add Heading' }).click();
      await expect(canvas.getByTestId('canvas-node')).toHaveCount(before + 1);
      await page.getByRole('button', { name: 'Undo' }).click();
      await expect(canvas.getByTestId('canvas-node')).toHaveCount(before);
      await page
        .locator('label')
        .filter({ has: page.getByRole('radio', { name: 'Mobile' }) })
        .click();
      await expect(canvas).toHaveAttribute('data-breakpoint', 'mobile');
    });

    test('preview mode: the preview bar and the save status are fully visible', async ({
      page,
    }) => {
      await openEditor(page);
      await page.getByRole('button', { name: 'Preview' }).click();
      await expectHeaderIntact(page, 'Preview actions');
      await expectFooterIntact(page);
      await page.getByRole('button', { name: 'Exit preview' }).click();
      await expect(page.getByRole('toolbar', { name: 'Editor actions' })).toBeVisible();
      await expectHeaderIntact(page, 'Editor actions', viewport.editRows);
    });
  });
}

test.describe('compact toolbar controls (default viewport)', () => {
  test('the width selector keeps radio keyboard navigation', async ({ page }) => {
    const canvas = await openEditor(page);
    await page.getByRole('radio', { name: 'Desktop' }).focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: 'Tablet' })).toBeChecked();
    await expect(page.getByRole('radio', { name: 'Tablet' })).toBeFocused();
    await expect(canvas).toHaveAttribute('data-breakpoint', 'tablet');
    await page.keyboard.press('ArrowRight');
    await expect(canvas).toHaveAttribute('data-breakpoint', 'mobile');
    await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled(); // no history
  });

  test('icon-only controls show their name in a tooltip on hover', async ({ page }) => {
    const canvas = await openEditor(page);
    await canvas.locator('[data-node-id="t1"] [data-select-target]').click();
    await page.getByRole('button', { name: 'Duplicate', exact: true }).hover();
    await expect(page.getByRole('tooltip')).toHaveText('Duplicate (Ctrl/⌘ + D)');
    await page
      .locator('label')
      .filter({ has: page.getByRole('radio', { name: 'Mobile' }) })
      .hover();
    await expect(page.getByRole('tooltip').filter({ hasText: 'Mobile' })).toHaveText(
      'Mobile (375 px)',
    );
  });
});

test.describe('header tooltips in the wrapped header (1024 × 768)', () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  // Found by the auto-fit E2E run (intermittent "tooltip intercepts pointer events"): a
  // selector tooltip opens below the selector, over the second row, and AntD keeps a tooltip
  // open while the pointer is over it, so it could block "Preview" underneath.
  test('a selector tooltip never covers a second-row control for the pointer', async ({ page }) => {
    const canvas = await openEditor(page);
    const second = page.locator('[data-header-group="end"] button');
    await expect(second).toHaveCount(4);
    for (const name of ['Desktop', 'Tablet', 'Mobile']) {
      await page.mouse.move(0, 0);
      await page
        .locator('label')
        .filter({ has: page.getByRole('radio', { name }) })
        .hover();
      await expect(page.getByRole('tooltip').filter({ hasText: name })).toBeVisible();
      const blocked = await second.evaluateAll((buttons) =>
        buttons
          .filter((button) => {
            const r = button.getBoundingClientRect();
            const hit = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
            return hit === null || !(hit === button || button.contains(hit));
          })
          .map((button) => button.textContent),
      );
      expect(blocked, `under the "${name}" tooltip`).toEqual([]);
    }
    await page.getByRole('button', { name: 'Preview', exact: true }).click({ timeout: 5000 });
    await expect(canvas).toHaveAttribute('data-mode', 'preview');
  });
});
