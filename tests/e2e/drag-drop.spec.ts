import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { SEEDED_DOCUMENT, childIds, openEditor, seedStorage } from './fixtures';

/** Same narrowly scoped type cast as a11y-smoke.spec.ts (TD-1, ADR-011). */
type AxePage = ConstructorParameters<typeof AxeBuilder>[0]['page'];

/** Seeded page: Section 1 [h1 "Welcome", t1 "Hello world"], Section 2 [] */
test.beforeEach(async ({ page }) => {
  await seedStorage(page, JSON.stringify(SEEDED_DOCUMENT));
});

const handle = (page: Page, name: string) => page.getByRole('button', { name: `Drag ${name}` });
const live = (page: Page) => page.getByTestId('dnd-live-region');
const overlay = (page: Page) => page.getByTestId('drag-overlay');
const sectionOrder = (canvas: Locator) =>
  canvas
    .locator('[data-node-type="section"]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-node-id')));
const nodeCount = (canvas: Locator) => canvas.getByTestId('canvas-node').count();

async function center(locator: Locator, part: 'top' | 'middle' | 'bottom' = 'middle') {
  const box = await locator.boundingBox();
  if (!box) throw new Error('element is not visible');
  const fraction = part === 'top' ? 0.25 : part === 'bottom' ? 0.75 : 0.5;
  return { x: box.x + box.width / 2, y: box.y + box.height * fraction };
}

/** Starts a pointer drag on `source` (past the 6 px activation distance, SPEC §8.1). */
async function pointerPickUp(page: Page, source: Locator) {
  const start = await center(source);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 12, start.y + 12, { steps: 4 });
}

async function pointerMoveTo(page: Page, point: { x: number; y: number }) {
  await page.mouse.move(point.x, point.y, { steps: 8 });
}

async function keyboardPickUp(page: Page, name: string) {
  await handle(page, name).focus();
  await page.keyboard.press('Space');
  await expect(live(page)).toContainText('current position');
}

test.describe('US-4 keyboard drag (P6-D7)', () => {
  test('reorders Sections: Section 2 moves above Section 1', async ({ page }) => {
    const canvas = await openEditor(page);
    await keyboardPickUp(page, 'Section 2');
    await page.keyboard.press('ArrowUp');
    await expect(live(page)).toHaveText('Section 2, position 1 on the page.');
    await page.keyboard.press('Space');
    await expect.poll(() => sectionOrder(canvas)).toEqual(['s2', 's1']);
    await expect(live(page)).toHaveText('Section 2 moved to position 1 on the page.');
    await expect(handle(page, 'Section 1')).toBeFocused(); // its root position is now 1
  });

  test('moves a leaf into the empty Section; undo restores it in one step', async ({ page }) => {
    const canvas = await openEditor(page);
    await keyboardPickUp(page, 'Heading: Welcome');
    await page.keyboard.press('ArrowDown'); // after Hello world
    await page.keyboard.press('ArrowDown'); // Section 2, position 1
    await expect(live(page)).toHaveText('Heading: Welcome, Section 2, position 1.');
    await page.keyboard.press('Enter');
    await expect.poll(() => childIds(canvas, 's2')).toEqual(['h1']);
    await expect(handle(page, 'Heading: Welcome')).toBeFocused();

    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => childIds(canvas, 's1')).toEqual(['h1', 't1']);
    await expect.poll(() => childIds(canvas, 's2')).toEqual([]);
  });

  test('Esc cancels: nothing changes and the controls work again', async ({ page }) => {
    const canvas = await openEditor(page);
    await canvas.locator('[data-node-id="t1"] [data-select-target]').click();
    await keyboardPickUp(page, 'Heading: Welcome');
    // During the drag the Delete key and the toolbar Delete do nothing.
    await expect(page.getByRole('button', { name: 'Delete', exact: true })).toBeDisabled();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Delete');
    await page.keyboard.press('Escape');
    await expect(live(page)).toHaveText('Move cancelled. Heading: Welcome stays where it was.');
    expect(await childIds(canvas, 's1')).toEqual(['h1', 't1']);
    await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Delete', exact: true })).toBeEnabled();
  });

  test('no serious or critical axe violations mid-drag', async ({ page }) => {
    await openEditor(page);
    await keyboardPickUp(page, 'Heading: Welcome');
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(() => document.getAnimations().length === 0);
    const violations = (
      await new AxeBuilder({ page: page as unknown as AxePage }).analyze()
    ).violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(violations.map((v) => v.id)).toEqual([]);
    await page.keyboard.press('Escape');
  });
});

test.describe('FR-6 pointer drag (P6-D8)', () => {
  test('the side of the same leaf decides before or after (midpoint crossing)', async ({
    page,
  }) => {
    const canvas = await openEditor(page);
    const text = canvas.locator('[data-node-id="t1"]');
    await pointerPickUp(page, handle(page, 'Heading: Welcome'));
    await pointerMoveTo(page, await center(text, 'top'));
    await expect(live(page)).toHaveText('Heading: Welcome, current position.');
    await pointerMoveTo(page, await center(text, 'bottom'));
    await expect(live(page)).toHaveText('Heading: Welcome, Section 1, position 2.');
    await page.mouse.up();
    await expect.poll(() => childIds(canvas, 's1')).toEqual(['t1', 'h1']);
  });

  test('moves a leaf into an empty Section', async ({ page }) => {
    const canvas = await openEditor(page);
    await pointerPickUp(page, handle(page, 'Text: Hello world'));
    await pointerMoveTo(page, await center(canvas.locator('[data-drop-zone="section-body:s2"]')));
    await expect(overlay(page)).toHaveAttribute('data-allowed', 'true');
    await page.mouse.up();
    await expect.poll(() => childIds(canvas, 's2')).toEqual(['t1']);
  });

  test('reorders Sections through a root gap', async ({ page }) => {
    const canvas = await openEditor(page);
    await pointerPickUp(page, handle(page, 'Section 2'));
    await pointerMoveTo(page, await center(canvas.locator('[data-drop-zone="root-gap:0"]')));
    await page.mouse.up();
    await expect.poll(() => sectionOrder(canvas)).toEqual(['s2', 's1']);
  });
});

test.describe('FR-7 invalid drops are rejected with feedback', () => {
  test('a Section dropped inside another Section', async ({ page }) => {
    const canvas = await openEditor(page);
    await pointerPickUp(page, handle(page, 'Section 2'));
    await pointerMoveTo(page, await center(canvas.locator('[data-node-id="t1"]')));
    await expect(overlay(page)).toContainText('Not allowed here');
    await page.mouse.up();
    await expect(live(page)).toHaveText('Section 2 cannot be dropped here. Nothing changed.');
    expect(await sectionOrder(canvas)).toEqual(['s1', 's2']);
    await expect(page.getByRole('button', { name: 'Undo' })).toBeDisabled();
  });

  test('a library leaf dropped in a root gap (US-1)', async ({ page }) => {
    const canvas = await openEditor(page);
    const before = await nodeCount(canvas);
    await pointerPickUp(page, page.getByTestId('library-item-text'));
    await pointerMoveTo(page, await center(canvas.locator('[data-drop-zone="root-gap:1"]')));
    await expect(overlay(page)).toContainText('Not allowed here');
    await page.mouse.up();
    expect(await nodeCount(canvas)).toBe(before);
  });

  test('a drop outside the canvas', async ({ page }) => {
    const canvas = await openEditor(page);
    await pointerPickUp(page, handle(page, 'Heading: Welcome'));
    const panel = page.getByRole('complementary', { name: 'Properties' });
    await pointerMoveTo(page, await center(panel));
    await expect(overlay(page)).toContainText('Not allowed here');
    await page.mouse.up();
    expect(await childIds(canvas, 's1')).toEqual(['h1', 't1']);
  });
});

test.describe('US-1 drag from the library (FR-2, P6-D5)', () => {
  test('dropping on a Section adds exactly one node there', async ({ page }) => {
    const canvas = await openEditor(page);
    const before = await nodeCount(canvas);
    await pointerPickUp(page, page.getByTestId('library-item-button'));
    await pointerMoveTo(page, await center(canvas.locator('[data-drop-zone="section-body:s2"]')));
    await page.mouse.up();
    await expect.poll(() => childIds(canvas, 's2')).toHaveLength(1);
    expect(await nodeCount(canvas)).toBe(before + 1);
    await expect(canvas.locator('[data-node-type="button"]')).toHaveCount(1);
  });

  test('releasing back over the library adds nothing (no click-to-add)', async ({ page }) => {
    const canvas = await openEditor(page);
    const before = await nodeCount(canvas);
    const item = page.getByTestId('library-item-heading');
    await pointerPickUp(page, item);
    await pointerMoveTo(page, await center(item));
    await page.mouse.up();
    await expect(item).toBeEnabled();
    expect(await nodeCount(canvas)).toBe(before);
    // A later genuine click still adds one node.
    await item.click();
    await expect.poll(() => nodeCount(canvas)).toBe(before + 1);
  });
});
