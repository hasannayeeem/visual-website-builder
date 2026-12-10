import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { parseHexColor, type Rgba } from '../../src/core/inspector/contrast';
import {
  PAGE_BACKGROUND,
  fontSizePx,
  fontWeight,
  textColor,
  type TextBearingNode,
} from '../../src/core/inspector/rendering';
import { SEEDED_DOCUMENT, openEditor, seedStorage } from './fixtures';

/**
 * P9-D2′: the inspector's rendering assumptions (font size, weight, inherited text color and the
 * background layers) must match what browsers actually compute, in the edit canvas, preview and
 * the exported HTML. A mismatch here means the inspector would judge a different page from the
 * one the user sees (the P8 Button lesson).
 */

const px = (value: number) => ({ value, unit: 'px' });
const side = (value: number) => ({
  top: px(value),
  right: px(value),
  bottom: px(value),
  left: px(value),
});
const style = (extra: Record<string, unknown> = {}) => ({
  padding: side(0),
  margin: side(0),
  ...extra,
});

const heading = (id: string, level: number, extra: Record<string, unknown> = {}) => ({
  id,
  type: 'heading',
  props: { text: `Probe ${id}`, level, style: style(extra) },
});
const text = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  type: 'text',
  props: { text: `Probe ${id}`, style: style(extra) },
});
const button = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  type: 'button',
  props: { label: `Probe ${id}`, href: '', openInNewTab: false, style: style(extra) },
});
const section = (id: string, children: string[], backgroundColor?: string) => ({
  id,
  type: 'section',
  children,
  props: {
    direction: 'column',
    gap: px(8),
    alignItems: 'start',
    justifyContent: 'start',
    style: { padding: side(8), margin: side(0), ...(backgroundColor ? { backgroundColor } : {}) },
  },
});

const LEAVES = [
  heading('hl1', 1),
  heading('hl2', 2),
  heading('hl3', 3),
  heading('hl4', 4),
  heading('hl5', 5),
  heading('hl6', 6),
  heading('hpx', 2, { fontSize: px(11), fontWeight: 400 }),
  heading('hrem', 4, { fontSize: { value: 1.5, unit: 'rem' } }),
  text('trem', { fontSize: { value: 1.25, unit: 'rem' } }),
  text('tw', { fontWeight: 600 }),
  button('bbold', { fontWeight: 700, fontSize: { value: 1, unit: 'rem' } }),
  // In a colored Section, with no color of their own.
  text('tplain'),
  button('bplain'),
  heading('hplain', 3, { backgroundColor: '#ffffff80' }),
  button('bbg', { backgroundColor: '#0958d9' }),
] as const;

const DOCUMENT = structuredClone(SEEDED_DOCUMENT) as { document: Record<string, unknown> };
DOCUMENT.document = {
  page: { title: 'Rendering probe', description: '', lang: 'en' },
  rootIds: ['s1', 's2'],
  nodes: {
    s1: section(
      's1',
      LEAVES.slice(0, 11).map((leaf) => leaf.id),
    ),
    s2: section(
      's2',
      LEAVES.slice(11).map((leaf) => leaf.id),
      '#00000080',
    ),
    ...Object.fromEntries(LEAVES.map((leaf) => [leaf.id, leaf])),
  },
};

const SECTION_OF: Record<string, string> = Object.fromEntries(
  LEAVES.map((leaf, index) => [leaf.id, index < 11 ? 's1' : 's2']),
);
const SECTION_BG: Record<string, string | undefined> = { s1: undefined, s2: '#00000080' };

type Computed = {
  fontSize: string;
  fontWeight: string;
  color: string;
  background: string;
  sectionBackground: string;
};

/** Reads computed styles of the element showing `Probe <id>`, and of its Section. */
async function computed(page: Page, id: string): Promise<Computed> {
  const match = page.getByText(`Probe ${id}`, { exact: true }).first();
  return match.evaluate((element) => {
    const target = element.closest('h1,h2,h3,h4,h5,h6,p,a') ?? element;
    const own = getComputedStyle(target);
    const sectionElement = target.closest('section');
    return {
      fontSize: own.fontSize,
      fontWeight: own.fontWeight,
      color: own.color,
      background: own.backgroundColor,
      sectionBackground: sectionElement ? getComputedStyle(sectionElement).backgroundColor : '',
    };
  });
}

/** Parses a computed `rgb()`/`rgba()` color (all three engines serialize to these forms). */
function parseCss(value: string): Rgba {
  const match = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/.exec(value);
  if (!match) throw new Error(`Unexpected computed color ${value}`);
  const [, r, g, b, a] = match;
  return { r: Number(r), g: Number(g), b: Number(b), a: a === undefined ? 1 : Number(a) };
}

const TRANSPARENT: Rgba = { r: 0, g: 0, b: 0, a: 0 };

/** Returns a mismatch description, or null when the computed color matches. */
function colorMismatch(actual: string, expected: Rgba, what: string): string | null {
  const parsed = parseCss(actual);
  // Fully transparent colors are serialized as rgba(0, 0, 0, 0) whatever their channels.
  if (expected.a === 0) return parsed.a === 0 ? null : `${what}: ${actual}, expected transparent`;
  const off =
    (['r', 'g', 'b'] as const).some((c) => Math.abs(parsed[c] - expected[c]) > 0.5) ||
    // Engines serialize alpha with 2–3 decimals (224/255 = 0.878… → 0.88).
    Math.abs(parsed.a - expected.a) > 0.005;
  return off ? `${what}: ${actual}, expected ${JSON.stringify(expected)}` : null;
}

function expectColor(actual: string, expected: Rgba, what: string) {
  expect(colorMismatch(actual, expected, what)).toBeNull();
}

const hex = (value: string): Rgba => {
  const parsed = parseHexColor(value);
  if (!parsed) throw new Error(`bad fixture color ${value}`);
  return parsed;
};

/** Collects every mismatch of one view, so a failure reports all of them at once. */
async function assertAll(page: Page, view: string) {
  const mismatches: string[] = [];
  for (const leaf of LEAVES) {
    // The fixture leaves are schema-shaped text-bearing nodes.
    const node = leaf as unknown as TextBearingNode;
    const actual = await computed(page, leaf.id);
    const label = `${view} ${leaf.id}`;
    if (Math.abs(Number.parseFloat(actual.fontSize) - fontSizePx(node)) > 0.01) {
      mismatches.push(`${label} font-size: ${actual.fontSize}, expected ${fontSizePx(node)}px`);
    }
    if (Number(actual.fontWeight) !== fontWeight(node)) {
      mismatches.push(`${label} font-weight: ${actual.fontWeight}, expected ${fontWeight(node)}`);
    }
    const ownBg = node.props.style.backgroundColor;
    const sectionBg = SECTION_BG[SECTION_OF[leaf.id] ?? ''];
    for (const mismatch of [
      colorMismatch(actual.color, hex(textColor(node)), `${label} color`),
      colorMismatch(actual.background, ownBg ? hex(ownBg) : TRANSPARENT, `${label} background`),
      colorMismatch(
        actual.sectionBackground,
        sectionBg ? hex(sectionBg) : TRANSPARENT,
        `${label} section background`,
      ),
    ]) {
      if (mismatch) mismatches.push(mismatch);
    }
  }
  expect.soft(mismatches, view).toEqual([]);
}

test.describe('Inspector rendering assumptions match computed styles (P9-D2′)', () => {
  test.beforeEach(async ({ page }) => {
    await seedStorage(page, JSON.stringify(DOCUMENT));
  });

  test('edit canvas, preview and exported HTML', async ({ page, browser }) => {
    const canvas = await openEditor(page);
    await expect(canvas.getByText('Probe hl1', { exact: true })).toBeVisible();

    await test.step('edit canvas', async () => {
      await assertAll(page, 'edit');
      // The page layer: the canvas frame applies PAGE_DEFAULTS (P8-D2).
      const frameBg = await canvas.evaluate((el) => getComputedStyle(el).backgroundColor);
      expectColor(frameBg, hex(PAGE_BACKGROUND), 'edit page background');
    });

    await test.step('preview', async () => {
      await page.getByTestId('toolbar-preview').click();
      await expect(page.getByTestId('preview-exit')).toBeVisible();
      await assertAll(page, 'preview');
      await page.getByTestId('preview-exit').click();
    });

    await test.step('exported HTML', async () => {
      const downloadPromise = page.waitForEvent('download');
      await page.getByRole('button', { name: 'Export', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Export HTML' }).click();
      const download = await downloadPromise;
      const path = test.info().outputPath(download.suggestedFilename());
      await download.saveAs(path);
      expect(await readFile(path, 'utf8')).toContain('Probe hl1');
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const exported = await context.newPage();
      await exported.goto(pathToFileURL(path).href);
      await assertAll(exported, 'export');
      const bodyBg = await exported.evaluate(() => getComputedStyle(document.body).backgroundColor);
      expectColor(bodyBg, hex(PAGE_BACKGROUND), 'export page background');
      await context.close();
    });
  });
});
