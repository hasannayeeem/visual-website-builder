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
    await expect(page.getByRole('main', { name: 'Canvas' })).toBeVisible();
    await expect(page.getByTestId('canvas-placeholder')).toBeVisible();
    expect(consoleErrors).toEqual([]);
  });
});
