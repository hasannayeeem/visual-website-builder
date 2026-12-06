import { expect, test } from '@playwright/test';
import { SEEDED_DOCUMENT, childIds, openEditor, seedStorage, selectTarget } from './fixtures';

test.beforeEach(async ({ page }) => {
  await seedStorage(page, JSON.stringify(SEEDED_DOCUMENT));
});

test.describe('US-3 delete and duplicate', () => {
  test('Delete removes the selected leaf and selects the next sibling', async ({ page }) => {
    const canvas = await openEditor(page);
    await selectTarget(canvas, 'h1').click();
    await page.keyboard.press('Delete');
    await expect.poll(() => childIds(canvas, 's1')).toEqual(['t1']);
    await expect(selectTarget(canvas, 't1')).toHaveAttribute('aria-pressed', 'true');
  });

  test('duplicating a section copies its children after it and selects the copy', async ({
    page,
  }) => {
    const canvas = await openEditor(page);
    await selectTarget(canvas, 's1').click();
    await page
      .getByRole('toolbar', { name: 'Editor actions' })
      .getByRole('button', { name: 'Duplicate' })
      .click();
    const roots = await canvas
      .locator(':scope > [data-node-id]')
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-node-id') ?? ''));
    expect(roots).toHaveLength(3);
    const copy = roots[1]!;
    expect(copy).not.toBe('s1');
    await expect.poll(() => childIds(canvas, copy)).toHaveLength(2);
    await expect(selectTarget(canvas, copy)).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('US-4 reorder and move (move buttons)', () => {
  test('a leaf at the end of a section moves down into the next section', async ({ page }) => {
    const canvas = await openEditor(page);
    await selectTarget(canvas, 't1').click();
    await canvas.getByRole('button', { name: 'Move Text down' }).click();
    await expect.poll(() => childIds(canvas, 's1')).toEqual(['h1']);
    await expect.poll(() => childIds(canvas, 's2')).toEqual(['t1']);
  });

  test('move buttons are disabled when no move is possible', async ({ page }) => {
    const canvas = await openEditor(page);
    await selectTarget(canvas, 'h1').click();
    await expect(canvas.getByRole('button', { name: 'Move Heading up' })).toBeDisabled();
    await selectTarget(canvas, 's2').click();
    await expect(canvas.getByRole('button', { name: 'Move Section down' })).toBeDisabled();
  });
});
