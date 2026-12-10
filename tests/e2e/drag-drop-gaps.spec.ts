import { expect, test, type Locator, type Page } from '@playwright/test';
import { SEEDED_DOCUMENT, childIds, keyboardPickUp, openEditor, seedStorage } from './fixtures';

/**
 * Deferred P6 test gaps (found by the phase-review skill validation runs, 2026-12-07; deferred
 * to P10 by the human): Tab during a keyboard drag, and a drop at a middle index.
 *
 * Seeded page: Section 1 [h1 "Welcome", t1 "Hello world"], Section 2 [a1, a2, a3].
 */
const DOCUMENT = structuredClone(SEEDED_DOCUMENT);
const s2 = DOCUMENT.document.nodes.s2;
s2.children = ['a1', 'a2', 'a3'] as never[];
const side = (v: number) => ({
  top: { value: v, unit: 'px' },
  right: { value: v, unit: 'px' },
  bottom: { value: v, unit: 'px' },
  left: { value: v, unit: 'px' },
});
for (const [id, text] of [
  ['a1', 'Alpha'],
  ['a2', 'Beta'],
  ['a3', 'Gamma'],
] as const) {
  Object.assign(DOCUMENT.document.nodes, {
    [id]: {
      id,
      type: 'text',
      props: { text, style: { lineHeight: 1.5, padding: side(0), margin: side(0) } },
    },
  });
}

test.beforeEach(async ({ page }) => {
  await seedStorage(page, JSON.stringify(DOCUMENT));
});

const live = (page: Page) => page.getByTestId('dnd-live-region');
const undo = (page: Page) => page.getByRole('button', { name: 'Undo' });
const previewButton = (page: Page) => page.getByRole('button', { name: 'Preview', exact: true });
const widthSelector = (page: Page) => page.getByRole('radiogroup', { name: 'Preview width' });

async function point(locator: Locator, fraction: number) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('element is not visible');
  return { x: box.x + box.width / 2, y: box.y + box.height * fraction };
}

test.describe('P6 deferred gaps (P10)', () => {
  test('Tab during a keyboard drag: the drag ends, nothing changes, the UI returns to idle', async ({
    page,
  }) => {
    const canvas = await openEditor(page);
    await keyboardPickUp(page, 'Heading: Welcome');
    await page.keyboard.press('ArrowDown');
    await expect(previewButton(page)).toBeDisabled(); // drag-state UI active (P7-D7)
    await page.keyboard.press('Tab');

    // The document and history are unchanged.
    expect(await childIds(canvas, 's1')).toEqual(['h1', 't1']);
    expect(await childIds(canvas, 's2')).toEqual(['a1', 'a2', 'a3']);
    await expect(undo(page)).toBeDisabled();
    // The drag-state UI is idle again.
    await expect(previewButton(page)).toBeEnabled();
    await expect(widthSelector(page).getByRole('radio').first()).toBeEnabled();
    await expect(page.locator('[data-drop-indicator]')).toHaveCount(0);
    await expect(live(page)).not.toContainText('current position');
  });

  test('keyboard: a leaf dropped between two siblings lands at exactly that index', async ({
    page,
  }) => {
    const canvas = await openEditor(page);
    await keyboardPickUp(page, 'Heading: Welcome');
    await page.keyboard.press('ArrowDown'); // Section 1, after Hello world
    await page.keyboard.press('ArrowDown'); // Section 2, position 1
    await page.keyboard.press('ArrowDown'); // Section 2, position 2 (between Alpha and Beta)
    await expect(live(page)).toHaveText('Heading: Welcome, Section 2, position 2.');
    await page.keyboard.press('Space');
    await expect.poll(() => childIds(canvas, 's2')).toEqual(['a1', 'h1', 'a2', 'a3']);
    expect(await childIds(canvas, 's1')).toEqual(['t1']);

    // Exactly one history entry: one undo restores the original order, then Undo is disabled.
    await undo(page).click();
    await expect.poll(() => childIds(canvas, 's2')).toEqual(['a1', 'a2', 'a3']);
    expect(await childIds(canvas, 's1')).toEqual(['h1', 't1']);
    await expect(undo(page)).toBeDisabled();
  });

  test('pointer: a leaf dropped between two siblings lands at exactly that index', async ({
    page,
  }) => {
    const canvas = await openEditor(page);
    const source = page.getByRole('button', { name: 'Drag Text: Hello world' });
    const start = await point(source, 0.5);
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x + 12, start.y + 12, { steps: 4 }); // past the 6 px activation
    // The upper half of Gamma: before Gamma, i.e. between Beta and Gamma.
    const gamma = canvas.locator('[data-node-id="a3"]');
    const target = await point(gamma, 0.25);
    await page.mouse.move(target.x, target.y, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => childIds(canvas, 's2')).toEqual(['a1', 'a2', 't1', 'a3']);
    expect(await childIds(canvas, 's1')).toEqual(['h1']);

    await undo(page).click();
    await expect.poll(() => childIds(canvas, 's2')).toEqual(['a1', 'a2', 'a3']);
    expect(await childIds(canvas, 's1')).toEqual(['h1', 't1']);
    await expect(undo(page)).toBeDisabled();
  });
});
