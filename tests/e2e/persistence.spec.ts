import { expect, test } from '@playwright/test';
import {
  SEEDED_DOCUMENT,
  STORAGE_KEY,
  statusBar,
  childIds,
  openEditor,
  openedDialog,
  seedStorage,
  selectTarget,
  waitForSaved,
} from './fixtures';

test.describe('US-8 autosave and restore', () => {
  test('an edit is autosaved and restored after reload with an empty history', async ({ page }) => {
    await seedStorage(page, JSON.stringify(SEEDED_DOCUMENT));
    const canvas = await openEditor(page);
    await selectTarget(canvas, 'h1').click();
    await page.keyboard.press('Delete');
    await waitForSaved(page);
    await page.reload();
    const reloaded = page.getByRole('region', { name: 'Canvas' });
    await expect(reloaded).toBeVisible();
    await expect.poll(() => childIds(reloaded, 's1')).toEqual(['t1']);
    await expect(page.getByTestId('toolbar-undo')).toBeDisabled();
  });

  test('corrupt stored data: recovered banner, data kept as a backup, the editor works', async ({
    page,
  }) => {
    await seedStorage(page, '{corrupt');
    const canvas = await openEditor(page);
    await expect(page.getByText('Your previously saved page could not be loaded')).toBeVisible();
    const keys = await page.evaluate(() => Object.keys(window.localStorage));
    const backup = keys.find((key) => key.startsWith('aiwb:document:backup:'));
    expect(backup).toBeDefined();
    expect(await page.evaluate((key) => window.localStorage.getItem(key), backup!)).toBe(
      '{corrupt',
    );
    await expect(canvas.getByTestId('canvas-node')).toHaveCount(1);
  });

  test('a newer schema version: autosave off, stored data never touched', async ({ page }) => {
    const future = JSON.stringify({ ...SEEDED_DOCUMENT, schemaVersion: 9 });
    await seedStorage(page, future);
    const canvas = await openEditor(page);
    await expect(
      page.getByText('This page was saved by a newer version of the editor'),
    ).toBeVisible();
    await expect(statusBar(page)).toHaveText('Autosave off');
    await page.getByRole('button', { name: 'Add Heading' }).click();
    await expect(canvas.getByRole('heading', { name: 'Heading' })).toBeVisible();
    await page.waitForTimeout(1200); // longer than the autosave debounce
    expect(await page.evaluate((key) => window.localStorage.getItem(key), STORAGE_KEY)).toBe(
      future,
    );
  });

  test('a change in another tab pauses autosave and offers the newer version', async ({
    context,
  }) => {
    const first = await context.newPage();
    await seedStorage(first, JSON.stringify(SEEDED_DOCUMENT));
    await openEditor(first);
    const second = await context.newPage();
    const secondCanvas = await openEditor(second);
    await selectTarget(secondCanvas, 'h1').click();
    await second.keyboard.press('Delete');
    await waitForSaved(second);

    await expect(first.getByText('This page was changed in another tab')).toBeVisible();
    await first.getByRole('button', { name: 'Load newer version' }).click();
    // Same opening-animation race as the import confirmation (see `openedDialog`).
    await (await openedDialog(first)).getByRole('button', { name: 'Replace my page' }).click();
    const firstCanvas = first.getByRole('region', { name: 'Canvas' });
    await expect.poll(() => childIds(firstCanvas, 's1')).toEqual(['t1']);
    await expect(first.getByText('This page was changed in another tab')).toBeHidden();
  });
});
