import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { SEEDED_DOCUMENT, STORAGE_KEY, openEditor, seedStorage, selectTarget } from './fixtures';

/** Same narrowly scoped type cast as a11y-smoke.spec.ts (TD-1, ADR-011). */
type AxePage = ConstructorParameters<typeof AxeBuilder>[0]['page'];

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
const section = (id: string, children: string[], padding = 24) => ({
  id,
  type: 'section',
  children,
  props: {
    direction: 'column',
    gap: px(16),
    alignItems: 'stretch',
    justifyContent: 'start',
    style: { padding: side(padding), margin: side(0) },
  },
});

/**
 * s1: the seeded heading (h2) and text; s2..s4 are tall spacers; s5 at the bottom holds an Image
 * without alt text (no src: no network), a low-contrast Text and a Button with a javascript: link.
 */
const DOCUMENT = structuredClone(SEEDED_DOCUMENT) as { document: Record<string, unknown> };
DOCUMENT.document = {
  page: { title: 'Inspector page', description: 'A page to inspect', lang: 'en' },
  rootIds: ['s1', 's2', 's3', 's4', 's5'],
  nodes: {
    ...SEEDED_DOCUMENT.document.nodes,
    s1: { ...SEEDED_DOCUMENT.document.nodes.s1, children: ['h1', 't1'] },
    s2: section('s2', ['sp2'], 200),
    s3: section('s3', ['sp3'], 200),
    s4: section('s4', ['sp4'], 200),
    sp2: { id: 'sp2', type: 'text', props: { text: 'Spacer two', style: style() } },
    sp3: { id: 'sp3', type: 'text', props: { text: 'Spacer three', style: style() } },
    sp4: { id: 'sp4', type: 'text', props: { text: 'Spacer four', style: style() } },
    s5: section('s5', ['img', 'low', 'bad']),
    img: {
      id: 'img',
      type: 'image',
      props: {
        src: '',
        alt: '',
        decorative: false,
        width: { value: 50, unit: '%' },
        style: style(),
      },
    },
    low: {
      id: 'low',
      type: 'text',
      props: { text: 'Hard to read', style: style({ color: '#777777' }) },
    },
    bad: {
      id: 'bad',
      type: 'button',
      props: {
        label: 'Click me',
        href: 'javascript:alert(1)',
        openInNewTab: false,
        style: style(),
      },
    },
  },
};

const inspectorTab = (page: Page) => page.getByRole('tab', { name: /^Inspector \(\d+\)$/ });
const propertiesTab = (page: Page) => page.getByRole('tab', { name: 'Properties' });
const inspector = (page: Page) => page.getByRole('complementary', { name: 'Inspector' });
const issue = (page: Page, text: string | RegExp) =>
  inspector(page).getByRole('button', { name: text });

async function openInspector(page: Page) {
  await inspectorTab(page).click();
  await expect(inspector(page)).toBeVisible();
  await expect(page.getByTestId('inspector-summary')).not.toHaveText(/Inspecting|Not inspected/);
}

test.describe('US-11 Inspect the page (FR-21, FR-22)', () => {
  test.beforeEach(async ({ page }) => {
    await seedStorage(page, JSON.stringify(DOCUMENT));
  });

  test('lists the missing alt text and the contrast error with its measured ratio', async ({
    page,
  }) => {
    await openEditor(page);
    await openInspector(page);
    const errors = inspector(page).getByRole('list', { name: 'Errors' });
    await expect(errors.getByRole('button', { name: /Image missing alt text/ })).toBeVisible();
    // #777777 on white = 4.478…: shown truncated, never rounded up to a passing 4.48/4.5.
    await expect(
      errors.getByRole('button', { name: /Contrast 4\.47:1 is below 4\.5:1/ }),
    ).toBeVisible();
  });

  test('activating an issue selects its node and scrolls it into view; fixing it removes it', async ({
    page,
  }) => {
    const canvas = await openEditor(page);
    const imageTarget = selectTarget(canvas, 'img');
    await expect(imageTarget).not.toBeInViewport();
    await openInspector(page);
    const missingAlt = issue(page, /Image missing alt text/);
    await missingAlt.click();
    await expect(imageTarget).toHaveAttribute('aria-pressed', 'true');
    await expect(imageTarget).toBeInViewport();
    // Focus is not moved into the canvas. (WebKit on macOS does not focus a button on click,
    // so "focus stays on the issue" is asserted in the keyboard test.)
    await expect(imageTarget).not.toBeFocused();

    // Fix it in Properties, then come back: the automatic re-run removed the issue.
    await propertiesTab(page).click();
    await page
      .getByRole('complementary', { name: 'Properties' })
      .getByLabel('Alt text')
      .fill('A cat');
    await inspectorTab(page).click();
    await expect(issue(page, /Image missing alt text/)).toHaveCount(0);
    await expect(issue(page, /Contrast 4\.47:1/)).toBeVisible();
  });

  test('keyboard only: arrow to the tab, Tab to an issue, Enter and Space activate it', async ({
    page,
    browserName,
  }) => {
    // Safari's Tab skips buttons by default; Option+Tab is its keyboard path to every control.
    const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    const canvas = await openEditor(page);
    await propertiesTab(page).focus();
    await page.keyboard.press('ArrowRight');
    await expect(propertiesTab(page)).not.toBeFocused();
    await page.keyboard.press('Enter'); // activates the focused tab (AntD/rc-tabs)
    await expect(inspector(page)).toBeVisible();

    const contrast = issue(page, /Contrast 4\.47:1/);
    const missingAlt = issue(page, /Image missing alt text/);
    // Tab from the tab list into the panel until the first issue has focus.
    for (
      let i = 0;
      i < 6 && !(await missingAlt.evaluate((el) => el === document.activeElement));
      i += 1
    ) {
      await page.keyboard.press(tab);
    }
    await expect(missingAlt).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(selectTarget(canvas, 'img')).toHaveAttribute('aria-pressed', 'true');
    await expect(missingAlt).toBeFocused();

    await page.keyboard.press(tab);
    await expect(contrast).toBeFocused();
    await page.keyboard.press('Space');
    await expect(selectTarget(canvas, 'low')).toHaveAttribute('aria-pressed', 'true');
    await expect(selectTarget(canvas, 'low')).toBeInViewport();
    await expect(contrast).toBeFocused();
  });

  // Scoped to the right panel (tab list and inspector). The canvas holds the deliberately
  // low-contrast fixture text, and the rest of the editor is covered by a11y-smoke.spec.ts.
  test('the Inspector panel has no serious or critical axe violations', async ({ page }) => {
    await openEditor(page);
    await openInspector(page);
    await issue(page, /Image missing alt text/).click();
    await page.waitForFunction(() => document.getAnimations().length === 0);
    const violations = (
      await new AxeBuilder({ page: page as unknown as AxePage })
        .include('aside[aria-label="Inspector"]')
        .analyze()
    ).violations
      .filter((v) => v.impact === 'serious' || v.impact === 'critical')
      .map((v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(' ')).join('; ')}`);
    expect(violations).toEqual([]);
  });
});

test.describe('US-10 (inspector clause) and US-12', () => {
  test.beforeEach(async ({ page }) => {
    await seedStorage(page, JSON.stringify(DOCUMENT));
  });

  test('US-10: a javascript: Button link is reported as an unsafe URL', async ({ page }) => {
    await openEditor(page);
    await openInspector(page);
    const unsafe = inspector(page)
      .getByRole('list', { name: 'Errors' })
      .getByRole('button', { name: /Unsafe link URL; it is removed from the export/ });
    await expect(unsafe).toBeVisible();
    await expect(unsafe).toContainText('Button: Click me');
  });

  test('US-12: no API-key input anywhere, and nothing but the document in storage', async ({
    page,
  }) => {
    const canvas = await openEditor(page);
    const keyLike = /api.?key|token|secret|bearer|password/i;
    const scan = async () =>
      page.evaluate((source) => {
        const pattern = new RegExp(source, 'i');
        return [...document.querySelectorAll('input, textarea, label, [placeholder], [aria-label]')]
          .map((el) =>
            [el.getAttribute('aria-label'), el.getAttribute('placeholder'), el.textContent]
              .filter(Boolean)
              .join(' '),
          )
          .filter((text) => pattern.test(text));
      }, keyLike.source);

    expect(await scan()).toEqual([]);
    await openInspector(page);
    await page.getByRole('button', { name: 'Run' }).click();
    expect(await scan()).toEqual([]);
    await selectTarget(canvas, 'bad').click();
    await propertiesTab(page).click();
    expect(await scan()).toEqual([]);
    await expect(page.locator('input[type="password"]')).toHaveCount(0);

    const keys = await page.evaluate(() => Object.keys(window.localStorage));
    expect(keys).toEqual([STORAGE_KEY]);
    const cookies = await page.context().cookies();
    expect(cookies).toEqual([]);
  });
});
