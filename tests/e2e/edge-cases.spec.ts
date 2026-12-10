import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { SEEDED_DOCUMENT, openEditor, seedStorage } from './fixtures';

/** SPEC §13 rows that had no end-to-end test before P10 (traceability sweep, PLAN P10 T1). */

const side = (v: number) => ({
  top: { value: v, unit: 'px' },
  right: { value: v, unit: 'px' },
  bottom: { value: v, unit: 'px' },
  left: { value: v, unit: 'px' },
});

test.describe('SPEC §13 edge cases', () => {
  test('E9: a 10,000-character text wraps on the canvas; the inspector still runs', async ({
    page,
  }) => {
    const seeded = structuredClone(SEEDED_DOCUMENT);
    const words = Array.from({ length: 2000 }, (_, i) => `word${i % 10}`).join(' ');
    const text = words.slice(0, 10_000);
    expect(text).toHaveLength(10_000);
    seeded.document.nodes.t1.props.text = text;
    await seedStorage(page, JSON.stringify(seeded));
    const canvas = await openEditor(page);
    const paragraph = canvas.locator('[data-node-id="t1"] p');
    await expect(paragraph).toContainText('word9 word0');
    // Wraps inside the Desktop frame: no horizontal overflow from this paragraph.
    const { scrollWidth, clientWidth, height } = await paragraph.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      height: el.getBoundingClientRect().height,
    }));
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth);
    expect(height).toBeGreaterThan(200); // many lines
    await expect(page.getByRole('tab', { name: /^Inspector \(\d+\)$/ })).toBeVisible();
    await page.getByRole('tab', { name: /^Inspector \(\d+\)$/ }).click();
    await expect(page.getByTestId('inspector-summary')).toBeVisible();
  });

  test('E10: a broken image URL shows the canvas placeholder with the alt text; export keeps the URL', async ({
    page,
  }, testInfo) => {
    const MISSING = 'https://example.com/p10-missing.png';
    await page.context().route(MISSING, (route) => route.fulfill({ status: 404, body: '' }));
    const seeded = structuredClone(SEEDED_DOCUMENT);
    seeded.document.nodes.s1.children = ['h1', 't1', 'i1'] as never[];
    Object.assign(seeded.document.nodes, {
      i1: {
        id: 'i1',
        type: 'image',
        props: {
          src: MISSING,
          alt: 'A missing photo',
          decorative: false,
          width: { value: 100, unit: '%' },
          style: { padding: side(0), margin: side(0) },
        },
      },
    });
    await seedStorage(page, JSON.stringify(seeded));
    const canvas = await openEditor(page);
    const frame = canvas.locator('[data-node-id="i1"]');
    await expect(
      frame.getByRole('img', { name: 'Image placeholder: A missing photo' }),
    ).toBeVisible();
    await expect(frame.locator('img')).toHaveCount(0);
    await expect(frame.getByText('Image: A missing photo')).toBeVisible();

    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Export HTML' }).click();
    const download = await downloadPromise;
    const path = testInfo.outputPath(download.suggestedFilename());
    await download.saveAs(path);
    expect(await readFile(path, 'utf8')).toContain(`src="${MISSING}"`); // export unchanged
  });
});
