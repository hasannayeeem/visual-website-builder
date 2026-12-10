import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { SEEDED_DOCUMENT, childIds, openEditor, openedDialog, seedStorage } from './fixtures';

test.describe('US-9 JSON import and export', () => {
  test('exports the page as a versioned JSON file', async ({ page }) => {
    await seedStorage(page, JSON.stringify(SEEDED_DOCUMENT));
    await openEditor(page);
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Export JSON' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toMatch(/^seeded-page-\d{8}-\d{4}\.json$/);
    const content = JSON.parse(await readFile((await download.path())!, 'utf8'));
    expect(content.schemaVersion).toBe(1);
    expect(content.document).toEqual(SEEDED_DOCUMENT.document);
  });

  test('a valid file is imported after confirmation and history is cleared', async ({ page }) => {
    const canvas = await openEditor(page);
    await page.getByRole('button', { name: 'Add Heading' }).click();
    await page.getByLabel('Import JSON file').setInputFiles({
      name: 'page.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(SEEDED_DOCUMENT)),
    });
    const dialog = await openedDialog(page);
    await expect(dialog).toContainText('clears undo history');
    await dialog.getByRole('button', { name: 'Import' }).click();
    await expect.poll(() => childIds(canvas, 's1')).toEqual(['h1', 't1']);
    await expect(page.getByTestId('toolbar-undo')).toBeDisabled();
  });

  test('an invalid file shows a specific error and changes nothing', async ({ page }) => {
    const canvas = await openEditor(page);
    await page.getByLabel('Import JSON file').setInputFiles({
      name: 'broken.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{not json'),
    });
    await expect(page.getByText(/Import failed: The data is not valid JSON/)).toBeVisible();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(canvas.getByTestId('canvas-node')).toHaveCount(1);
  });
});
