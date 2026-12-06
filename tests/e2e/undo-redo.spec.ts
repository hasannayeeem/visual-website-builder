import { expect, test } from '@playwright/test';
import { SEEDED_DOCUMENT, childIds, openEditor, seedStorage, selectTarget } from './fixtures';

test.beforeEach(async ({ page }) => {
  await seedStorage(page, JSON.stringify(SEEDED_DOCUMENT));
});

test.describe('US-5 undo and redo', () => {
  test('a continuous typing burst is undone in one step', async ({ page }) => {
    const canvas = await openEditor(page);
    await selectTarget(canvas, 'h1').click();
    const text = page.getByLabel('Text', { exact: true });
    await text.fill('');
    await text.pressSequentially('Hello world');
    await text.blur();
    await expect(canvas.getByRole('heading', { name: 'Hello world' })).toBeVisible();
    await page.getByTestId('toolbar-undo').click();
    await expect(canvas.getByRole('heading', { name: 'Welcome' })).toBeVisible();
  });

  test('delete, undo restores it in place, redo deletes it again (shortcuts)', async ({ page }) => {
    const canvas = await openEditor(page);
    await selectTarget(canvas, 'h1').click();
    await page.keyboard.press('Delete');
    await expect.poll(() => childIds(canvas, 's1')).toEqual(['t1']);
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => childIds(canvas, 's1')).toEqual(['h1', 't1']);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect.poll(() => childIds(canvas, 's1')).toEqual(['t1']);
  });

  test('a new edit after undo clears redo', async ({ page }) => {
    const canvas = await openEditor(page);
    await selectTarget(canvas, 't1').click();
    await page.keyboard.press('Delete');
    await page.getByTestId('toolbar-undo').click();
    await expect(page.getByTestId('toolbar-redo')).toBeEnabled();
    await selectTarget(canvas, 'h1').click();
    await page.getByRole('button', { name: 'Add Button' }).click();
    await expect(page.getByTestId('toolbar-redo')).toBeDisabled();
  });

  test('selection changes are not undo steps', async ({ page }) => {
    const canvas = await openEditor(page);
    await selectTarget(canvas, 'h1').click();
    await selectTarget(canvas, 't1').click();
    await expect(page.getByTestId('toolbar-undo')).toBeDisabled();
  });
});
