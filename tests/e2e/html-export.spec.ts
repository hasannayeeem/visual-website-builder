import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { SEEDED_DOCUMENT, openEditor, seedStorage, selectTarget } from './fixtures';

/** Same narrowly scoped type cast as a11y-smoke.spec.ts (TD-1, ADR-011). */
type AxePage = ConstructorParameters<typeof AxeBuilder>[0]['page'];

const side = (value: number) => ({
  top: px(value),
  right: px(value),
  bottom: px(value),
  left: px(value),
});
function px(value: number) {
  return { value, unit: 'px' };
}

/** The seeded page plus a styled Button with a safe link (no images: no network needed). */
const DOCUMENT = structuredClone(SEEDED_DOCUMENT);
DOCUMENT.document.nodes.s1.children = ['h1', 't1', 'b1'];
Object.assign(DOCUMENT.document.nodes, {
  b1: {
    id: 'b1',
    type: 'button',
    props: {
      label: 'Go',
      href: 'https://example.com/',
      openInNewTab: true,
      style: {
        fontWeight: 600,
        color: '#ffffff',
        backgroundColor: '#0958d9',
        padding: { top: px(10), right: px(20), bottom: px(10), left: px(20) },
        margin: side(0),
      },
    },
  },
});

const properties = (page: Page) => page.getByRole('complementary', { name: 'Properties' });

/**
 * Saves the download under its suggested `.html` name in this test's output folder. Playwright's
 * temporary download file has no extension, and Chromium opens such a `file:` URL as plain text.
 */
async function exportHtml(page: Page): Promise<{ name: string; path: string; html: string }> {
  // Steps label each phase so a timeout trace shows where it stopped (no behaviour change).
  const downloadPromise = page.waitForEvent('download');
  await test.step('export: open menu and choose Export HTML', async () => {
    await page.getByRole('button', { name: 'Export', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Export HTML' }).click();
  });
  const download = await test.step('export: wait for download', () => downloadPromise);
  const name = download.suggestedFilename();
  const path = test.info().outputPath(name);
  await test.step('export: save download', () => download.saveAs(path));
  return { name, path, html: await readFile(path, 'utf8') };
}

/** Opens the exported file in a fresh page; records every request and dialog. */
async function openExport(browser: Browser, path: string, width = 1280) {
  const context = await test.step('open export: new context', () =>
    browser.newContext({ viewport: { width, height: 900 } }));
  const page = await test.step('open export: new page', () => context.newPage());
  const requests: string[] = [];
  const dialogs: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  page.on('dialog', (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  const url = pathToFileURL(path).href;
  await test.step('open export: navigate to file', () => page.goto(url));
  return { page, context, url, requests, dialogs };
}

test.describe('US-10 HTML export (FR-20)', () => {
  test.beforeEach(async ({ page }) => {
    await seedStorage(page, JSON.stringify(DOCUMENT));
  });

  test('downloads one standalone .html file with lang, title and meta description; no scripts', async ({
    page,
    browser,
  }) => {
    await openEditor(page);
    const panel = properties(page);
    await panel.getByLabel('Page title').fill('My landing page');
    await panel.getByLabel('Description').fill('A page about "things" & more');
    await panel.getByLabel('Language').fill('en-GB');
    await expect(panel.getByLabel('Language')).toHaveValue('en-GB');

    const { name, path, html } = await exportHtml(page);
    expect(name).toMatch(/^my-landing-page-\d{8}-\d{4}\.html$/);
    expect(html.startsWith('<!doctype html>\n<html lang="en-GB">')).toBe(true);
    expect(html).toContain('<title>My landing page</title>');
    expect(html).toContain(
      '<meta name="description" content="A page about &quot;things&quot; &amp; more">',
    );
    expect(html).not.toMatch(/<script/i);
    expect(html.match(/<style>/g)).toHaveLength(1);

    // Standalone: no application runtime, external script or stylesheet (no requests at all here).
    const exported = await openExport(browser, path);
    // Firefox reports no request event for the file: navigation itself; the others do.
    expect(exported.requests.filter((url) => url !== exported.url)).toEqual([]);
    expect(await exported.page.locator('script').count()).toBe(0);
    await expect(exported.page).toHaveTitle('My landing page');
    expect(await exported.page.locator('html').getAttribute('lang')).toBe('en-GB');
    await test.step('close export context', () => exported.context.close());
  });

  test('a <script> in text is exported as escaped text only, and never runs', async ({
    page,
    browser,
  }) => {
    const canvas = await openEditor(page);
    await selectTarget(canvas, 't1').click();
    await properties(page).getByLabel('Text', { exact: true }).fill('<script>alert(1)</script>');

    const { path, html } = await exportHtml(page);
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toMatch(/<script/i);

    const exported = await openExport(browser, path);
    await expect(exported.page.getByText('<script>alert(1)</script>')).toBeVisible();
    expect(await exported.page.locator('script').count()).toBe(0);
    expect(exported.dialogs).toEqual([]);
    await test.step('close export context', () => exported.context.close());
  });

  test('a javascript: Button link is not exported; the label stays as plain text', async ({
    page,
    browser,
  }) => {
    // US-10's third clause ("the inspector reports an unsafe URL") is P9; this is the exporter half.
    const canvas = await openEditor(page);
    await selectTarget(canvas, 'b1').click();
    await properties(page).getByLabel('Link URL').fill('javascript:alert(1)');

    const { path, html } = await exportHtml(page);
    expect(html).not.toContain('javascript:');
    expect(html).toMatch(/<span class="c\d+">Go<\/span>/);

    const exported = await openExport(browser, path);
    await expect(exported.page.getByText('Go', { exact: true })).toBeVisible();
    expect(await exported.page.getByRole('link').count()).toBe(0);
    await exported.page.getByText('Go', { exact: true }).click();
    expect(exported.dialogs).toEqual([]);
    expect(exported.page.url()).toBe(exported.url);
    await test.step('close export context', () => exported.context.close());
  });

  test('a safe link opens in a new tab with rel="noopener noreferrer"; exporting is not an edit', async ({
    page,
    browser,
  }) => {
    await openEditor(page);
    const undo = page.getByRole('button', { name: 'Undo' });
    await expect(undo).toBeDisabled();
    const { path } = await exportHtml(page);
    await expect(undo).toBeDisabled(); // no history entry
    const exported = await openExport(browser, path);
    const link = exported.page.getByRole('link', { name: 'Go' });
    await expect(link).toHaveAttribute('href', 'https://example.com/');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    await test.step('close export context', () => exported.context.close());
  });

  test('the exported page has no serious or critical axe violations', async ({ page, browser }) => {
    await openEditor(page);
    const { path } = await exportHtml(page);
    const exported = await openExport(browser, path);
    const violations = (
      await new AxeBuilder({ page: exported.page as unknown as AxePage }).analyze()
    ).violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.help}`);
    expect(violations).toEqual([]);
    await test.step('close export context', () => exported.context.close());
  });

  test('the export matches the canvas preview at the 1280 px Desktop width (FR-20)', async ({
    page,
    browser,
  }) => {
    const canvas = await openEditor(page);
    const { path } = await exportHtml(page);
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await expect(canvas).toHaveAttribute('data-mode', 'preview');
    // Preview at 1920 × 1080 hides the panels, so the 1280 px frame is unscaled.
    await expect
      .poll(() => canvas.evaluate((frame) => getComputedStyle(frame).transform))
      .toBe('none');

    const exported = await openExport(browser, path, 1280);
    const measure = (root: Locator) =>
      root.evaluate((element) =>
        [...element.querySelectorAll('section, section > *')].map((node) => {
          const style = getComputedStyle(node);
          const box = node.getBoundingClientRect();
          const keys = [
            'font-family',
            'font-size',
            'font-weight',
            'line-height',
            'color',
            'background-color',
            'margin',
            'padding',
            'display',
            'text-decoration-line',
          ];
          return {
            tag: node.tagName.toLowerCase(),
            ...Object.fromEntries(keys.map((key) => [key, style.getPropertyValue(key)])),
            width: Math.round(box.width),
            height: Math.round(box.height),
          };
        }),
      );
    const inCanvas = await measure(canvas);
    const inExport = await measure(exported.page.locator('main'));
    expect(inCanvas.length).toBe(5); // 2 sections, heading, text, button
    // The canvas Button is a non-navigating <span>; the export's is an <a>. Everything else matches.
    const withoutTag = (rows: typeof inCanvas) =>
      rows.map((row) => Object.fromEntries(Object.entries(row).filter(([key]) => key !== 'tag')));
    expect(withoutTag(inExport)).toEqual(withoutTag(inCanvas));
    expect(inExport.map((row) => row.tag)).toEqual(['section', 'h2', 'p', 'a', 'section']);
    await test.step('close export context', () => exported.context.close());
  });
});

/**
 * Regression (manual review, P8): a Button must keep its intrinsic size in the export, as on the
 * canvas, under every Section alignment. Linked (<a>) and unlinked (<span>) buttons, in column
 * sections aligned stretch / center / end and in a stretching row section.
 */
const BUTTON_LAYOUTS = structuredClone(SEEDED_DOCUMENT);
{
  const nodes = BUTTON_LAYOUTS.document.nodes as Record<string, unknown>;
  const section = (id: string, children: string[], direction: string, alignItems: string) => ({
    id,
    type: 'section',
    children,
    props: {
      direction,
      gap: px(16),
      alignItems,
      justifyContent: 'start',
      style: { padding: side(24), margin: side(0) },
    },
  });
  const button = (id: string, label: string, href: string) => ({
    id,
    type: 'button',
    props: {
      label,
      href,
      openInNewTab: false,
      style: {
        fontWeight: 600,
        color: '#ffffff',
        backgroundColor: '#0958d9',
        padding: { top: px(10), right: px(20), bottom: px(10), left: px(20) },
        margin: side(0),
      },
    },
  });
  for (const key of Object.keys(nodes)) delete nodes[key];
  Object.assign(nodes, {
    s1: section('s1', ['b1', 'b2'], 'column', 'stretch'),
    s2: section('s2', ['b3', 'b4'], 'column', 'center'),
    s3: section('s3', ['b5'], 'column', 'end'),
    s4: section('s4', ['h1', 'b6', 'b7'], 'row', 'stretch'),
    b1: button('b1', 'Linked stretch', 'https://example.com/'),
    b2: button('b2', 'Unlinked stretch', ''),
    b3: button('b3', 'Linked center', 'https://example.com/'),
    b4: button('b4', 'Unlinked center', 'javascript:alert(1)'),
    b5: button('b5', 'Linked end', 'https://example.com/'),
    b6: button('b6', 'Linked row', 'https://example.com/'),
    b7: button('b7', 'Unlinked row', ''),
    h1: {
      id: 'h1',
      type: 'heading',
      props: { text: 'A taller row item', level: 1, style: { padding: side(40), margin: side(0) } },
    },
  });
  BUTTON_LAYOUTS.document.rootIds = ['s1', 's2', 's3', 's4'];
}
const BUTTON_LABELS = [
  'Linked stretch',
  'Unlinked stretch',
  'Linked center',
  'Unlinked center',
  'Linked end',
  'Linked row',
  'Unlinked row',
];

test.describe('HTML export: Button size and position match the canvas (regression)', () => {
  test.beforeEach(async ({ page }) => {
    await seedStorage(page, JSON.stringify(BUTTON_LAYOUTS));
  });

  test('linked and unlinked buttons keep their canvas size and offset in every alignment', async ({
    page,
    browser,
  }) => {
    const canvas = await openEditor(page);
    const { path } = await exportHtml(page);
    // Layout sizes and offsets from the button's own section, unaffected by the canvas scale.
    const measure = (root: Locator) =>
      Promise.all(
        BUTTON_LABELS.map((label) =>
          root.getByText(label, { exact: true }).evaluate((element: HTMLElement) => {
            const section = element.closest('section') as HTMLElement;
            const own = element.getBoundingClientRect();
            const box = section.getBoundingClientRect();
            const scale = box.width / section.offsetWidth;
            return {
              label: element.textContent,
              width: element.offsetWidth,
              height: element.offsetHeight,
              fromLeft: Math.round((own.left - box.left) / scale),
              fromRight: Math.round((box.right - own.right) / scale),
            };
          }),
        ),
      );
    const inEdit = await measure(canvas);

    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await expect(canvas).toHaveAttribute('data-mode', 'preview');
    await expect
      .poll(() => canvas.evaluate((frame) => getComputedStyle(frame).transform))
      .toBe('none');
    const inPreview = await measure(canvas);

    const exported = await openExport(browser, path, 1280);
    const inExport = await measure(exported.page.locator('main'));
    // The buttons' own sizes equal the canvas's in edit mode, preview and the export.
    const sizes = (rows: typeof inEdit) =>
      rows.map(({ label, width, height }) => ({ label, width, height }));
    expect(sizes(inPreview)).toEqual(sizes(inEdit));
    expect(sizes(inExport)).toEqual(sizes(inEdit));
    // Position within the section (alignment) matches the preview, which has no edit chrome.
    expect(inExport).toEqual(inPreview);
    await test.step('close export context', () => exported.context.close());
  });
});
