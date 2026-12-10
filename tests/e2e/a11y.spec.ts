import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { createNode, createSectionNode } from '../../src/core/model/factory';
import type { Node, PageDocument } from '../../src/core/model/schema';
import {
  SEEDED_DOCUMENT,
  openEditor,
  seedStorage,
  selectTarget,
  seriousOrCritical,
  settled,
} from './fixtures';

/**
 * NFR-4 (PLAN P10, D10/D11): 0 serious or critical axe violations in the editor (edit and
 * preview mode, with overlays and recovery banners) and in the exported HTML.
 * Images are served by `context.route` from a local PNG, so this spec needs no network.
 */

const PHOTO = 'https://example.com/p10-photo.png';
const MISSING = 'https://example.com/p10-missing.png';
const LONG_ALT = 'A long description of a photograph showing a mountain lake at sunrise';
const LONG_HEADING = 'A heading that is considerably longer than forty characters in total';
/** 1 × 1 transparent PNG. */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

async function serveImages(context: BrowserContext) {
  await context.route(PHOTO, (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PNG }),
  );
  await context.route(MISSING, (route) => route.fulfill({ status: 404, body: '' }));
}

function leaf(node: Node, props: Record<string, unknown>): Node {
  return { ...node, props: { ...node.props, ...props } } as Node;
}

/** Every component type and the image states that matter for names and contrast. */
function richDocument(): PageDocument {
  const nodes: Record<string, Node> = {
    h1: leaf(createNode('heading', 'h1'), { text: 'Rich page', level: 1 }),
    h2: leaf(createNode('heading', 'h2'), { text: LONG_HEADING }),
    t1: leaf(createNode('text', 't1'), { text: 'Body text\nwith a second line' }),
    b1: leaf(createNode('button', 'b1'), { label: 'Visit', href: 'https://example.com/' }),
    b2: leaf(createNode('button', 'b2'), { label: 'No link' }),
    i1: leaf(createNode('image', 'i1'), { src: '', alt: '' }),
    i2: leaf(createNode('image', 'i2'), { src: '', alt: LONG_ALT }),
    i3: leaf(createNode('image', 'i3'), { src: PHOTO, alt: 'A photo' }),
    i4: leaf(createNode('image', 'i4'), { src: PHOTO, alt: '', decorative: true }),
    i5: leaf(createNode('image', 'i5'), { src: MISSING, alt: 'A missing photo' }),
  };
  const s1 = createSectionNode('s1', ['h1', 't1', 'b1', 'b2']);
  const base = createSectionNode('s2', ['h2', 'i1', 'i2', 'i3', 'i4', 'i5']);
  const s2 = { ...base, props: { ...base.props, direction: 'row' as const } };
  return {
    page: { title: 'Rich page', description: 'Every component type', lang: 'en' },
    rootIds: ['s1', 's2'],
    nodes: { ...nodes, s1, s2 },
  };
}

const RICH = () =>
  JSON.stringify({
    schemaVersion: 1,
    savedAt: '2026-12-10T00:00:00.000Z',
    document: richDocument(),
  });

async function openRich(page: Page) {
  await serveImages(page.context());
  await seedStorage(page, RICH());
  const canvas = await openEditor(page);
  await expect(canvas.getByTestId('canvas-node')).toHaveCount(12);
  return canvas;
}

const chooseWidth = (page: Page, name: string) =>
  page
    .getByRole('radiogroup', { name: 'Preview width' })
    .locator('label')
    .filter({ has: page.getByRole('radio', { name }) })
    .click();

test.describe('NFR-4 accessibility: the editor', () => {
  test('edit mode, a blank page', async ({ page }) => {
    await openEditor(page);
    expect(await seriousOrCritical(page)).toEqual([]);
  });

  test('canvas select targets: the accessible name contains the visible text (WCAG 2.5.3)', async ({
    page,
  }) => {
    await openRich(page);
    expect(await seriousOrCritical(page, '[aria-label="Canvas"]')).toEqual([]);
  });

  test('edit mode, rich page: page settings, then each component type selected', async ({
    page,
  }) => {
    test.setTimeout(90_000); // eleven full-page scans; not a stability workaround
    const canvas = await openRich(page);
    expect(await seriousOrCritical(page), 'nothing selected').toEqual([]);
    for (const id of ['s1', 'h1', 'h2', 't1', 'b1', 'b2', 'i1', 'i2', 'i3', 'i4', 'i5']) {
      await selectTarget(canvas, id).click();
      expect(await seriousOrCritical(page), `${id} selected`).toEqual([]);
    }
  });

  test('the Inspector tab', async ({ page }) => {
    await openRich(page);
    await page.getByRole('tab', { name: /^Inspector \(\d+\)$/ }).click();
    await expect(page.getByTestId('inspector-summary')).toBeVisible();
    expect(await seriousOrCritical(page)).toEqual([]);
  });

  test('overlays: Export menu, import and reset confirmations, a validation error', async ({
    page,
  }) => {
    const canvas = await openRich(page);
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await expect(page.getByRole('menuitem', { name: 'Export HTML' })).toBeVisible();
    expect(await seriousOrCritical(page), 'Export menu').toEqual([]);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('menuitem', { name: 'Export HTML' })).toBeHidden();

    await page.getByLabel('Import JSON file').setInputFiles({
      name: 'page.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(SEEDED_DOCUMENT)),
    });
    await expect(page.getByRole('dialog')).toContainText('clears undo history');
    expect(await seriousOrCritical(page), 'import confirmation').toEqual([]);
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await page.getByRole('button', { name: 'New page' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    expect(await seriousOrCritical(page), 'reset confirmation').toEqual([]);
    await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    await selectTarget(canvas, 'h1').click();
    await page.getByLabel('Padding top', { exact: true }).fill('-5');
    await page.getByLabel('Padding top', { exact: true }).press('Tab');
    await expect(page.locator('.ant-form-item-explain-error').first()).toBeVisible();
    expect(await seriousOrCritical(page), 'validation error').toEqual([]);
  });

  test('recovery banners: corrupt data, a newer version', async ({ context }) => {
    const corrupt = await context.newPage();
    await seedStorage(corrupt, '{corrupt');
    await openEditor(corrupt);
    await expect(corrupt.getByText('Your previously saved page could not be loaded')).toBeVisible();
    expect(await seriousOrCritical(corrupt), 'corrupt').toEqual([]);
    await corrupt.close();

    const newer = await context.newPage();
    await newer.addInitScript(
      (raw) => {
        window.localStorage.clear();
        window.localStorage.setItem('aiwb:document', raw);
      },
      JSON.stringify({ ...SEEDED_DOCUMENT, schemaVersion: 9 }),
    );
    await openEditor(newer);
    await expect(
      newer.getByText('This page was saved by a newer version of the editor'),
    ).toBeVisible();
    expect(await seriousOrCritical(newer), 'newer version').toEqual([]);
    await newer.close();
  });

  test('recovery banner: a change in another tab', async ({ context }) => {
    const first = await context.newPage();
    await seedStorage(first, JSON.stringify(SEEDED_DOCUMENT));
    await openEditor(first);
    const second = await context.newPage();
    const secondCanvas = await openEditor(second);
    await selectTarget(secondCanvas, 'h1').click();
    await second.keyboard.press('Delete');
    await expect(first.getByText('This page was changed in another tab')).toBeVisible();
    expect(await seriousOrCritical(first)).toEqual([]);
  });

  test('preview mode at Desktop, Tablet and Mobile', async ({ page }) => {
    await openRich(page);
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Exit preview' })).toBeVisible();
    for (const width of ['Desktop', 'Tablet', 'Mobile']) {
      await chooseWidth(page, width);
      await settled(page);
      expect(await seriousOrCritical(page), width).toEqual([]);
    }
  });
});

test.describe('NFR-4 accessibility: the exported HTML', () => {
  test('the exported rich page has no serious or critical violations', async ({
    page,
    browser,
  }, testInfo) => {
    await openRich(page);
    const downloadPromise = page.waitForEvent('download');
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Export HTML' }).click();
    const download = await downloadPromise;
    const path = testInfo.outputPath(download.suggestedFilename());
    await download.saveAs(path);
    expect(await readFile(path, 'utf8')).toContain(PHOTO); // the safe image URL is kept

    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await serveImages(context);
    const exported = await context.newPage();
    await exported.goto(pathToFileURL(path).href);
    await expect(exported.getByRole('heading', { name: 'Rich page' })).toBeVisible();
    expect(await seriousOrCritical(exported)).toEqual([]);
    await context.close();
  });
});
