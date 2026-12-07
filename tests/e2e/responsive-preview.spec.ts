import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  SEEDED_DOCUMENT,
  childIds,
  openEditor,
  seedStorage,
  selectTarget,
  statusBar,
} from './fixtures';

/** Same narrowly scoped type cast as a11y-smoke.spec.ts (TD-1, ADR-011). */
type AxePage = ConstructorParameters<typeof AxeBuilder>[0]['page'];

type Seeded = typeof SEEDED_DOCUMENT;
const clone = (): Seeded => JSON.parse(JSON.stringify(SEEDED_DOCUMENT)) as Seeded;

/** Seeded page with Section 1 holding `count` extra Text nodes (a tall page). */
function tallDocument(count: number): Seeded {
  const seeded = clone();
  const nodes = seeded.document.nodes as Record<string, unknown>;
  for (let i = 2; i < count + 2; i += 1) {
    nodes[`t${i}`] = { ...seeded.document.nodes.t1, id: `t${i}` };
    seeded.document.nodes.s1.children.push(`t${i}`);
  }
  return seeded;
}

const radio = (page: Page, name: string) => page.getByRole('radio', { name });
/** AntD visually hides the native radio input; users click the option's label. */
const chooseWidth = (page: Page, name: string) =>
  page
    .getByRole('radiogroup', { name: 'Preview width' })
    .locator('label')
    .filter({ has: radio(page, name) })
    .click();
const live = (page: Page) => page.getByTestId('dnd-live-region');
/** Keyboard pick-up; dnd-kit attaches its key listeners on the next tick (same as drag-drop.spec). */
async function keyboardPickUp(page: Page, name: string) {
  await page.getByRole('button', { name: `Drag ${name}` }).focus();
  await page.keyboard.press('Space');
  await expect(live(page)).toContainText('current position');
}
const workArea = (page: Page) => page.getByRole('main', { name: 'Editor' });
const preview = (page: Page) => page.getByRole('button', { name: 'Preview', exact: true });
const exitPreview = (page: Page) => page.getByRole('button', { name: 'Exit preview' });
const library = (page: Page) => page.getByRole('complementary', { name: 'Component library' });
const properties = (page: Page) => page.getByRole('complementary', { name: 'Properties' });
const undo = (page: Page) => page.getByRole('button', { name: 'Undo' });

const width = async (locator: Locator) => (await locator.boundingBox())?.width;
const overflowX = (locator: Locator) =>
  locator.evaluate((el) => ({ scroll: el.scrollWidth, client: el.clientWidth }));
const tops = (locator: Locator) =>
  locator.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().top)));

async function seriousOrCritical(page: Page) {
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const { violations } = await new AxeBuilder({ page: page as unknown as AxePage }).analyze();
  return violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).join('; ')}`);
}

/**
 * The centre of the part of `target` that is visible inside the work area. Pointer drags in a
 * horizontally scrolled frame must aim at what the user can actually see.
 */
async function visibleCenter(page: Page, target: Locator) {
  await target.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'center' }));
  const box = await target.boundingBox();
  const inWorkArea = await target.evaluate((el) => el.closest('main') !== null);
  const area = inWorkArea ? await workArea(page).boundingBox() : box;
  if (!box || !area) throw new Error('not visible');
  const left = Math.max(box.x, area.x);
  const right = Math.min(box.x + box.width, area.x + area.width);
  const top = Math.max(box.y, area.y);
  const bottom = Math.min(box.y + box.height, area.y + area.height);
  expect(right - left, 'target is visible horizontally').toBeGreaterThan(0);
  expect(bottom - top, 'target is visible vertically').toBeGreaterThan(0);
  return { x: (left + right) / 2, y: (top + bottom) / 2 };
}

async function pointerDrag(page: Page, source: Locator, target: Locator) {
  const start = await visibleCenter(page, source);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 12, start.y + 12, { steps: 4 });
  const end = await visibleCenter(page, target);
  await page.mouse.move(end.x, end.y, { steps: 8 });
  await page.mouse.up();
}

/** Section 2 as a row of five Buttons, built through the UI (click-to-add, Direction = Row). */
async function rowOfButtons(page: Page, canvas: Locator) {
  await selectTarget(canvas, 's2').click();
  for (let i = 0; i < 5; i += 1) {
    if (i > 0) await selectTarget(canvas, 's2').click();
    await page.getByTestId('library-item-button').click();
  }
  await expect.poll(() => childIds(canvas, 's2')).toHaveLength(5);
  await selectTarget(canvas, 's2').click();
  await properties(page).getByLabel('Direction').click();
  await page.getByTitle('Row', { exact: true }).click();
  await expect(canvas.locator('[data-node-id="s2"] section')).toHaveCSS('flex-direction', 'row');
}

test.describe('default viewport (1920 × 1080)', () => {
  test.beforeEach(async ({ page }) => {
    await seedStorage(page, JSON.stringify(SEEDED_DOCUMENT));
  });

  test('US-7: Mobile is a 375 px frame and row Sections wrap; Desktop keeps one line', async ({
    page,
  }) => {
    const canvas = await openEditor(page);
    await rowOfButtons(page, canvas);
    const buttons = canvas.locator('[data-node-id="s2"] section > [data-node-id]');

    expect(await width(canvas)).toBe(1280);
    expect(new Set(await tops(buttons)).size).toBe(1);

    await chooseWidth(page, 'Mobile');
    expect(await width(canvas)).toBe(375);
    expect(new Set(await tops(buttons)).size).toBeGreaterThan(1);
    const editOverflow = await overflowX(canvas);
    expect(editOverflow.scroll).toBeLessThanOrEqual(editOverflow.client);

    await preview(page).click();
    const previewButtons = canvas.locator('section').nth(1).locator(':scope > span');
    await expect(previewButtons).toHaveCount(5);
    expect(new Set(await tops(previewButtons)).size).toBeGreaterThan(1);
    const previewOverflow = await overflowX(canvas);
    expect(previewOverflow.scroll).toBeLessThanOrEqual(previewOverflow.client);
  });

  test('Tablet and Desktop widths; never scaled with transforms', async ({ page }) => {
    const canvas = await openEditor(page);
    await chooseWidth(page, 'Tablet');
    expect(await width(canvas)).toBe(768);
    await expect(canvas).toHaveCSS('transform', 'none');
    await chooseWidth(page, 'Desktop');
    expect(await width(canvas)).toBe(1280);
    await expect(canvas).toHaveCSS('transform', 'none');
  });

  test('preview hides every editing affordance; Tab never reaches the hidden panels', async ({
    page,
  }) => {
    const canvas = await openEditor(page);
    await selectTarget(canvas, 'h1').click();
    await preview(page).click();
    await expect(exitPreview(page)).toBeFocused();

    for (const selector of [
      '[data-select-target]',
      '[data-drag-handle]',
      '[data-node-toolbar]',
      '[data-drop-zone]',
    ]) {
      await expect(canvas.locator(selector)).toHaveCount(0);
    }
    await expect(library(page)).toBeHidden();
    await expect(properties(page)).toBeHidden();
    await expect(page.getByRole('toolbar', { name: 'Editor actions' })).toHaveCount(0);
    await expect(canvas.getByRole('heading', { name: 'Welcome' })).toBeVisible();

    const reachedPanels: string[] = [];
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press('Tab');
      const inPanel = await page.evaluate(
        () =>
          document.activeElement?.closest(
            '[aria-label="Component library"], [aria-label="Properties"]',
          ) !== null,
      );
      if (inPanel)
        reachedPanels.push(await page.evaluate(() => document.activeElement?.outerHTML ?? ''));
    }
    expect(reachedPanels).toEqual([]);
  });

  test('a breakpoint chosen in preview is kept on exit (Esc), with the selection', async ({
    page,
  }) => {
    const canvas = await openEditor(page);
    await selectTarget(canvas, 't1').click();
    await chooseWidth(page, 'Tablet');
    await preview(page).click();
    await chooseWidth(page, 'Mobile'); // selector works inside preview
    expect(await width(canvas)).toBe(375);

    await page.keyboard.press('Escape');
    await expect(preview(page)).toBeFocused();
    await expect(radio(page, 'Mobile')).toBeChecked();
    expect(await width(canvas)).toBe(375);
    await expect(canvas.locator('[data-node-id="t1"]')).toHaveAttribute('data-selected', 'true');
  });

  test('"Exit preview" returns to editing with the same breakpoint and selection', async ({
    page,
  }) => {
    const canvas = await openEditor(page);
    await selectTarget(canvas, 'h1').click();
    await chooseWidth(page, 'Mobile');
    await preview(page).click();
    await exitPreview(page).click();
    await expect(radio(page, 'Mobile')).toBeChecked();
    await expect(canvas.locator('[data-node-id="h1"]')).toHaveAttribute('data-selected', 'true');
    await expect(preview(page)).toBeFocused();
  });

  test('switching views creates no history entry and is not persisted', async ({ page }) => {
    const canvas = await openEditor(page);
    const status = await statusBar(page).textContent();
    await chooseWidth(page, 'Mobile');
    await preview(page).click();
    await chooseWidth(page, 'Tablet');
    await page.keyboard.press('Escape');
    await expect(undo(page)).toBeDisabled();
    await expect(statusBar(page)).toHaveText(status ?? '');

    await page.reload();
    await expect(radio(page, 'Desktop')).toBeChecked();
    await expect(preview(page)).toBeVisible(); // edit mode
    expect(await width(canvas)).toBe(1280);
  });

  test('the breakpoint selector and "Preview" are disabled during a drag (P7-D7)', async ({
    page,
  }) => {
    const canvas = await openEditor(page);
    const controls = [radio(page, 'Desktop'), radio(page, 'Tablet'), radio(page, 'Mobile')];
    await keyboardPickUp(page, 'Heading: Welcome');
    for (const control of [...controls, preview(page)]) await expect(control).toBeDisabled();
    await page.keyboard.press('Escape');
    for (const control of [...controls, preview(page)]) await expect(control).toBeEnabled();

    await keyboardPickUp(page, 'Heading: Welcome');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Space');
    await expect.poll(() => childIds(canvas, 's1')).toEqual(['t1', 'h1']);
    for (const control of [...controls, preview(page)]) await expect(control).toBeEnabled();
  });

  test('the base stylesheet does not change Ant Design controls in the canvas (P7-D3)', async ({
    page,
  }) => {
    const canvas = await openEditor(page);
    await selectTarget(canvas, 'h1').click();
    const result = await page.evaluate(() => {
      const properties = [
        'box-sizing',
        'margin',
        'padding',
        'width',
        'height',
        'font-size',
        'line-height',
        'white-space',
        'overflow-wrap',
      ];
      const elements = [
        document.querySelector('[data-drag-handle="h1"]'),
        document.querySelector('[data-node-toolbar] button'),
        document.querySelector('[data-node-id="s1"] [data-select-target]'),
      ];
      const read = () =>
        elements.map((el) =>
          el ? properties.map((p) => getComputedStyle(el).getPropertyValue(p)).join('|') : null,
        );
      const sheet = document.querySelector<HTMLStyleElement>('.aiwb-canvas > style')?.sheet;
      if (!sheet) return null;
      const withBase = read();
      sheet.disabled = true;
      const withoutBase = read();
      sheet.disabled = false;
      return { withBase, withoutBase };
    });
    expect(result).not.toBeNull();
    expect(result?.withBase.every((value) => value !== null)).toBe(true);
    expect(result?.withBase).toEqual(result?.withoutBase);
  });

  test('limitation: oversized user content overflows the frame visibly, unclipped', async ({
    page,
  }) => {
    const seeded = clone();
    // Applied on every load, after the beforeEach seed.
    seeded.document.nodes.s1.props.style.padding.left.value = 400; // the spacing maximum, wider than the 375 px frame
    await page.addInitScript((raw) => {
      window.localStorage.setItem('aiwb:document', raw);
    }, JSON.stringify(seeded));
    const canvas = await openEditor(page);
    await chooseWidth(page, 'Mobile');
    await preview(page).click();
    await expect(canvas).toHaveCSS('overflow-x', 'visible');
    const overflow = await overflowX(canvas);
    expect(overflow.scroll).toBeGreaterThan(overflow.client);
    const text = canvas.getByText('Hello world');
    await expect(text).toBeVisible();
    const textBox = await text.boundingBox();
    const frame = await canvas.boundingBox();
    expect((textBox?.x ?? 0) + (textBox?.width ?? 0)).toBeGreaterThan((frame?.x ?? 0) + 375);
  });

  test('no serious or critical axe violations: preview at Mobile, editing at Tablet', async ({
    page,
  }) => {
    const canvas = await openEditor(page);
    await chooseWidth(page, 'Tablet');
    await selectTarget(canvas, 'h1').click();
    expect(await seriousOrCritical(page)).toEqual([]);
    await chooseWidth(page, 'Mobile');
    await preview(page).click();
    expect(await seriousOrCritical(page)).toEqual([]);
  });
});

test.describe('1280 × 720 regression (Desktop frame scaled to fit the work area, P7-D9)', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test.beforeEach(async ({ page }) => {
    await seedStorage(page, JSON.stringify(SEEDED_DOCUMENT));
  });

  // Approved change (P7-D9 supersedes the fixed-width part of P7-D2): was "the work area
  // scrolls horizontally".
  test('Desktop is scaled to fit: no horizontal scrolling; both panels keep their widths', async ({
    page,
  }) => {
    const canvas = await openEditor(page);
    expect(Number(await canvas.getAttribute('data-scale'))).toBeLessThan(1);
    const area = await overflowX(workArea(page));
    expect(area.scroll).toBeLessThanOrEqual(area.client);
    await expect(library(page)).toBeVisible();
    await expect(properties(page)).toBeVisible();
    expect(await width(library(page))).toBe(220);
    expect(await width(properties(page))).toBe(320);
  });

  test('click-to-add and undo', async ({ page }) => {
    const canvas = await openEditor(page);
    await selectTarget(canvas, 's2').click();
    await page.getByTestId('library-item-text').click();
    await expect.poll(() => childIds(canvas, 's2')).toHaveLength(1);
    await undo(page).click();
    await expect.poll(() => childIds(canvas, 's2')).toEqual([]);
  });

  test('keyboard move', async ({ page }) => {
    const canvas = await openEditor(page);
    await keyboardPickUp(page, 'Heading: Welcome');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Space');
    await expect.poll(() => childIds(canvas, 's2')).toEqual(['h1']);
  });

  test('pointer drag: a leaf into the empty Section', async ({ page }) => {
    const canvas = await openEditor(page);
    await pointerDrag(
      page,
      page.getByRole('button', { name: 'Drag Text: Hello world' }),
      canvas.locator('[data-drop-zone="section-body:s2"]'),
    );
    await expect.poll(() => childIds(canvas, 's2')).toEqual(['t1']);
  });

  test('pointer drag: a Section reorder through a root gap', async ({ page }) => {
    const canvas = await openEditor(page);
    await pointerDrag(
      page,
      page.getByRole('button', { name: 'Drag Section 2' }),
      canvas.locator('[data-drop-zone="root-gap:0"]'),
    );
    await expect
      .poll(() =>
        canvas
          .locator('[data-node-type="section"]')
          .evaluateAll((els) => els.map((el) => el.getAttribute('data-node-id'))),
      )
      .toEqual(['s2', 's1']);
  });

  test('pointer drag: a library drop', async ({ page }) => {
    const canvas = await openEditor(page);
    await pointerDrag(
      page,
      page.getByTestId('library-item-button'),
      canvas.locator('[data-drop-zone="section-body:s2"]'),
    );
    await expect.poll(() => childIds(canvas, 's2')).toHaveLength(1);
  });

  // Approved change (P7-D9): the scaled frame no longer scrolls horizontally, so only the
  // vertical position is set; the horizontal one must stay 0.
  test('both scroll positions are restored after preview (tall page)', async ({ page }) => {
    await page.addInitScript(
      (raw) => {
        window.localStorage.setItem('aiwb:document', raw);
      },
      JSON.stringify(tallDocument(30)),
    );
    await openEditor(page);
    const area = workArea(page);
    await area.evaluate((el) => {
      el.scrollTop = 600;
    });
    const before = await area.evaluate((el) => [el.scrollLeft, el.scrollTop]);
    expect(before[0]).toBe(0);
    expect(before[1]).toBeGreaterThan(0);
    await preview(page).click();
    await page.keyboard.press('Escape');
    expect(await area.evaluate((el) => [el.scrollLeft, el.scrollTop])).toEqual(before);
  });

  test('no serious or critical axe violations in edit mode', async ({ page }) => {
    await openEditor(page);
    expect(await seriousOrCritical(page)).toEqual([]);
  });
});

test.describe('1024 × 768 (narrow)', () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test.beforeEach(async ({ page }) => {
    await seedStorage(page, JSON.stringify(SEEDED_DOCUMENT));
  });

  // Approved change (P7-D9): was "Desktop scrolls horizontally; a pointer drop in the
  // scrolled frame lands correctly".
  test('Desktop is scaled to fit; a pointer drop in the scaled frame lands correctly', async ({
    page,
  }) => {
    const canvas = await openEditor(page);
    expect(Number(await canvas.getAttribute('data-scale'))).toBeLessThan(0.5);
    const area = await overflowX(workArea(page));
    expect(area.scroll).toBeLessThanOrEqual(area.client);
    await pointerDrag(
      page,
      page.getByTestId('library-item-heading'),
      canvas.locator('[data-drop-zone="section-body:s2"]'),
    );
    await expect.poll(() => childIds(canvas, 's2')).toHaveLength(1);
  });

  test('Mobile fits without horizontal scrolling', async ({ page }) => {
    await openEditor(page);
    await chooseWidth(page, 'Mobile');
    const area = await overflowX(workArea(page));
    expect(area.scroll).toBeLessThanOrEqual(area.client);
  });
});
