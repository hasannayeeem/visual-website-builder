import { expect, test } from '@playwright/test';
import { SEEDED_DOCUMENT, openEditor, seedStorage, selectTarget } from './fixtures';

test.beforeEach(async ({ page }) => {
  await seedStorage(page, JSON.stringify(SEEDED_DOCUMENT));
});

test.describe('US-2 select and edit properties', () => {
  test('selecting a heading shows its grouped fields; edits update the canvas', async ({
    page,
  }) => {
    const canvas = await openEditor(page);
    await selectTarget(canvas, 'h1').click();
    const panel = page.getByRole('complementary', { name: 'Properties' });
    await expect(panel.getByRole('heading', { name: 'Heading properties' })).toBeVisible();
    for (const group of ['Content', 'Typography', 'Color', 'Spacing', 'Alignment']) {
      await expect(panel.getByRole('heading', { name: group })).toBeVisible();
    }

    await panel.getByLabel('Text', { exact: true }).fill('Hello builders');
    await expect(canvas.getByRole('heading', { name: 'Hello builders' })).toBeVisible();

    await panel.getByLabel('Level').click();
    // AntD renders a hidden a11y listbox plus visible option rows; click the visible row.
    await page.getByTitle('Heading 1').click();
    await expect(canvas.getByRole('heading', { level: 1, name: 'Hello builders' })).toBeVisible();
  });

  test('an invalid value shows an inline error and does not change the page', async ({ page }) => {
    const canvas = await openEditor(page);
    await selectTarget(canvas, 'h1').click();
    const fontSize = page.getByRole('spinbutton', { name: 'Font size' });
    await fontSize.fill('4');
    await expect(page.getByText(/out of range for fontSize/)).toBeVisible();
    const size = await canvas
      .getByRole('heading', { name: 'Welcome' })
      .evaluate((el) => getComputedStyle(el).fontSize);
    expect(size).not.toBe('4px');
  });
});

test.describe('US-6 page settings (editing; the exported <title> check is P8)', () => {
  test('shown when nothing is selected; invalid language is rejected', async ({ page }) => {
    await openEditor(page);
    const panel = page.getByRole('complementary', { name: 'Properties' });
    await expect(panel.getByRole('heading', { name: 'Page settings' })).toBeVisible();
    await panel.getByLabel('Page title').fill('My landing page');
    await expect(panel.getByLabel('Page title')).toHaveValue('My landing page');

    await panel.getByLabel('Language').fill('english');
    await expect(panel.getByText(/Invalid language tag/)).toBeVisible();
    await panel.getByLabel('Language').fill('en-GB');
    await expect(panel.getByText(/Invalid language tag/)).toBeHidden();
  });
});
