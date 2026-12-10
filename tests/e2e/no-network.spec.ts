import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { childIds, openEditor, recordRequests, selectTarget, waitForSaved } from './fixtures';

/**
 * NFR-11: no network requests in core flows (PLAN P10-D5). The journey uses only built-in
 * components without external resources. Requests are observed, never intercepted.
 */

const USER_IMAGE = 'https://example.invalid/p10-user-image.png'; // reserved TLD: never resolves

async function download(page: Page, item: 'Export HTML' | 'Export JSON') {
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export', exact: true }).click();
  await page.getByRole('menuitem', { name: item }).click();
  const file = await downloadPromise;
  const path = test.info().outputPath(file.suggestedFilename());
  await file.saveAs(path);
  return { path, text: await readFile(path, 'utf8') };
}

test.describe('NFR-11 no network requests in core flows', () => {
  test('the core journey makes no request after the initial load and none to other origins', async ({
    page,
    browser,
    baseURL,
  }) => {
    const appOrigin = new URL(baseURL ?? '').origin;
    const recorder = recordRequests(page, appOrigin);
    const canvas = await openEditor(page);
    await page.waitForLoadState('networkidle');
    recorder.startJourney();

    // add → edit → reorder → undo → preview → JSON and HTML export
    await page.getByRole('button', { name: 'Add Heading' }).click();
    await page.getByRole('button', { name: 'Add Text' }).click();
    const section =
      (await canvas.locator('[data-node-type="section"]').first().getAttribute('data-node-id')) ??
      '';
    const [headingId] = await childIds(canvas, section);
    await selectTarget(canvas, headingId ?? '').click();
    await page.getByLabel('Text', { exact: true }).fill('Offline page');
    await page
      .getByRole('group', { name: 'Move Heading' })
      .getByRole('button', {
        name: 'Move Heading down',
      })
      .click();
    await page.keyboard.press('ControlOrMeta+z');
    await waitForSaved(page);
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.getByRole('button', { name: 'Exit preview' }).click();
    await page.getByRole('tab', { name: /^Inspector \(\d+\)$/ }).click();
    await download(page, 'Export JSON');
    const html = await download(page, 'Export HTML');
    await page.waitForLoadState('networkidle');

    expect(recorder.appGenerated()).toEqual([]);
    expect(recorder.otherOrigins()).toEqual([]);
    expect(recorder.userConfigured()).toEqual([]);

    // The exported page itself makes no requests (Firefox reports no event for the file
    // navigation itself; the others do).
    const context = await browser.newContext();
    const exported = await context.newPage();
    const exportedUrl = pathToFileURL(html.path).href;
    const exportRequests: string[] = [];
    exported.on('request', (request) => exportRequests.push(request.url()));
    await exported.goto(exportedUrl);
    await expect(exported.getByRole('heading', { name: 'Offline page' })).toBeVisible();
    await exported.waitForLoadState('networkidle');
    expect(exportRequests.filter((url) => url !== exportedUrl)).toEqual([]);
    await context.close();
  });

  test('a user-configured external image is the only outside request, and the export keeps it', async ({
    page,
    baseURL,
  }) => {
    const appOrigin = new URL(baseURL ?? '').origin;
    const recorder = recordRequests(page, appOrigin, [USER_IMAGE]);
    const canvas = await openEditor(page);
    await page.waitForLoadState('networkidle');
    recorder.startJourney();

    await page.getByRole('button', { name: 'Add Image' }).click();
    const section =
      (await canvas.locator('[data-node-type="section"]').first().getAttribute('data-node-id')) ??
      '';
    const [imageId] = await childIds(canvas, section);
    await selectTarget(canvas, imageId ?? '').click();
    await page.getByLabel('Image URL').fill(USER_IMAGE);
    await page.getByRole('textbox', { name: 'Alt text', exact: true }).fill('A user image');
    await expect.poll(() => recorder.userConfigured().length).toBeGreaterThan(0);
    const html = await download(page, 'Export HTML');

    expect(recorder.appGenerated()).toEqual([]);
    expect([...new Set(recorder.otherOrigins())]).toEqual([USER_IMAGE]);
    expect(html.text).toContain(`src="${USER_IMAGE}"`); // existing export behaviour preserved
  });
});
