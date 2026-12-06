import { expect, test } from '@playwright/test';
import { SEEDED_DOCUMENT, childIds, openEditor, seedStorage, selectTarget } from './fixtures';

test.describe('US-1 add components (click paths, SPEC §8.5)', () => {
  test('in a blank page, a heading goes into the section and is selected', async ({ page }) => {
    const canvas = await openEditor(page);
    const section = await canvas.getByTestId('canvas-node').first().getAttribute('data-node-id');
    await page.getByRole('button', { name: 'Add Heading' }).click();
    const ids = await childIds(canvas, section!);
    expect(ids).toHaveLength(1);
    await expect(selectTarget(canvas, ids[0]!)).toHaveAttribute('aria-pressed', 'true');
    await expect(canvas.getByRole('heading', { name: 'Heading' })).toBeVisible();
  });

  test('a leaf is appended to the selected section, or inserted after the selected leaf', async ({
    page,
  }) => {
    await seedStorage(page, JSON.stringify(SEEDED_DOCUMENT));
    const canvas = await openEditor(page);

    await selectTarget(canvas, 's2').click();
    await page.getByRole('button', { name: 'Add Text' }).click();
    await expect.poll(() => childIds(canvas, 's2')).toHaveLength(1);

    await selectTarget(canvas, 'h1').click();
    await page.getByRole('button', { name: 'Add Button' }).click();
    const s1 = await childIds(canvas, 's1');
    expect(s1).toHaveLength(3);
    expect(s1[0]).toBe('h1');
    expect(s1[2]).toBe('t1');
  });

  test('a section is inserted after the selected section', async ({ page }) => {
    await seedStorage(page, JSON.stringify(SEEDED_DOCUMENT));
    const canvas = await openEditor(page);
    await selectTarget(canvas, 's1').click();
    await page.getByRole('button', { name: 'Add Section' }).click();
    const roots = await canvas
      .locator(':scope > [data-node-id]')
      .evaluateAll((nodes) => nodes.map((n) => n.getAttribute('data-node-id')));
    expect(roots).toHaveLength(3);
    expect(roots[0]).toBe('s1');
    expect(roots[2]).toBe('s2');
  });
});
