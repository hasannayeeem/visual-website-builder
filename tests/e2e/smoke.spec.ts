import { expect, test } from '@playwright/test';

test.describe('P1 smoke', () => {
  test('editor shell renders in a production build', async ({ page }) => {
    const consoleErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });

    await page.goto('/');

    await expect(page).toHaveTitle('AI-Assisted Website Builder');
    await expect(
      page.getByRole('heading', { level: 1, name: 'AI-Assisted Website Builder' }),
    ).toBeVisible();
    // P5 replacement of the P1 placeholder assertions: the canvas region with the blank
    // page's single empty section.
    const canvas = page.getByRole('region', { name: 'Canvas' });
    await expect(canvas).toBeVisible();
    await expect(canvas.getByTestId('canvas-node')).toHaveCount(1);
    expect(consoleErrors).toEqual([]);
  });
});
