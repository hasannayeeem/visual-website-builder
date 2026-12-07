import { expect, test, type Locator, type Page } from '@playwright/test';
import {
  SEEDED_DOCUMENT,
  STORAGE_KEY,
  childIds,
  openEditor,
  seedStorage,
  selectTarget,
  statusBar,
} from './fixtures';

/**
 * Auto-fit canvas (SPEC §10.2, approved P7-D9): the frame keeps its logical width
 * (1280/768/375), is drawn at a scale ≤ 1 that fits the work area, and the frame alone never
 * causes horizontal scrolling. Pointer and keyboard drag and drop stay accurate at fractional
 * scales; genuine content overflow and vertical scrolling are preserved.
 */

type Seeded = typeof SEEDED_DOCUMENT;
const clone = (): Seeded => JSON.parse(JSON.stringify(SEEDED_DOCUMENT)) as Seeded;

/** Section 1 holding `count` extra Text nodes (a tall page). */
function tallDocument(count: number): Seeded {
  const seeded = clone();
  const nodes = seeded.document.nodes as Record<string, unknown>;
  for (let i = 2; i < count + 2; i += 1) {
    nodes[`t${i}`] = { ...seeded.document.nodes.t1, id: `t${i}` };
    seeded.document.nodes.s1.children.push(`t${i}`);
  }
  return seeded;
}

const LOGICAL = { Desktop: 1280, Tablet: 768, Mobile: 375 } as const;
type Width = keyof typeof LOGICAL;

const radio = (page: Page, name: string) => page.getByRole('radio', { name });
const chooseWidth = (page: Page, name: Width) =>
  page
    .getByRole('radiogroup', { name: 'Preview width' })
    .locator('label')
    .filter({ has: radio(page, name) })
    .click();
const handle = (page: Page, name: string) => page.getByRole('button', { name: `Drag ${name}` });
const live = (page: Page) => page.getByTestId('dnd-live-region');
const undo = (page: Page) => page.getByRole('button', { name: 'Undo' });
const indicator = (page: Page) => page.getByTestId('canvas-scale');
const scaleOf = async (canvas: Locator) => Number(await canvas.getAttribute('data-scale'));

/** Same rule as `fitScale`: at most 1, rounded down to a thousandth. */
const expectedScale = (available: number, logical: number) =>
  available >= logical ? 1 : Math.floor((available / logical) * 1000) / 1000;

async function measure(page: Page) {
  return page.evaluate(() => {
    const area = document.querySelector<HTMLElement>('main')!; // the work area exists once open
    const frame = document.querySelector<HTMLElement>('[data-testid="canvas"]')!;
    const style = getComputedStyle(area);
    const padding = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
    const frameBox = frame.getBoundingClientRect();
    const areaBox = area.getBoundingClientRect();
    return {
      available: area.clientWidth - padding,
      scale: Number(frame.dataset.scale),
      logical: frame.offsetWidth,
      visualWidth: frameBox.width,
      frameCentre: (frameBox.left + frameBox.right) / 2,
      areaCentre: areaBox.left + area.clientLeft + area.clientWidth / 2,
      scrollWidth: area.scrollWidth,
      clientWidth: area.clientWidth,
      transform: getComputedStyle(frame).transform,
    };
  });
}

/** The frame fits: logical width kept, scale ≤ 1, centred, no horizontal scroll. */
async function expectFitted(page: Page, width: Width, where: string) {
  const m = await measure(page);
  const label = `${width} (${where}): ${JSON.stringify(m)}`;
  expect(m.logical, label).toBe(LOGICAL[width]);
  expect(m.scale, label).toBe(expectedScale(m.available, LOGICAL[width]));
  expect(m.scale, label).toBeLessThanOrEqual(1);
  expect(Math.abs(m.visualWidth - LOGICAL[width] * m.scale), label).toBeLessThanOrEqual(0.5);
  expect(m.visualWidth, label).toBeLessThanOrEqual(m.available + 0.5);
  expect(Math.abs(m.frameCentre - m.areaCentre), label).toBeLessThanOrEqual(1);
  expect(m.scrollWidth, label).toBeLessThanOrEqual(m.clientWidth);
  if (m.scale === 1) expect(m.transform, label).toBe('none');
  await expect(indicator(page)).toHaveText(`Canvas ${Math.floor(m.scale * 100 + 1e-9)}%`);
  return m.scale;
}

async function center(locator: Locator, part: 'top' | 'middle' | 'bottom' = 'middle') {
  await locator.scrollIntoViewIfNeeded();
  const box = await locator.boundingBox();
  if (!box) throw new Error('element is not visible');
  const fraction = part === 'top' ? 0.25 : part === 'bottom' ? 0.75 : 0.5;
  return { x: box.x + box.width / 2, y: box.y + box.height * fraction };
}

async function pointerPickUp(page: Page, source: Locator) {
  const start = await center(source);
  await page.mouse.move(start.x, start.y);
  await page.mouse.down();
  await page.mouse.move(start.x + 12, start.y + 12, { steps: 4 });
}

const sectionOrder = (canvas: Locator) =>
  canvas
    .locator('[data-node-type="section"]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-node-id')));

for (const viewport of [
  { width: 1920, height: 1080 },
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
]) {
  test.describe(`fit at ${viewport.width} × ${viewport.height}`, () => {
    test.use({ viewport });

    test('every breakpoint fits in edit and preview mode, never above 100%', async ({ page }) => {
      await seedStorage(page, JSON.stringify(SEEDED_DOCUMENT));
      await openEditor(page);
      for (const width of ['Desktop', 'Tablet', 'Mobile'] as const) {
        await chooseWidth(page, width);
        await expectFitted(page, width, 'edit');
        await page.getByRole('button', { name: 'Preview', exact: true }).click();
        await expectFitted(page, width, 'preview');
        await page.keyboard.press('Escape');
        await expect(radio(page, width)).toBeChecked();
        await expectFitted(page, width, 'edit after preview');
      }
    });
  });
}

test.describe('fit: layout, resizing, history and persistence', () => {
  test.use({ viewport: { width: 1920, height: 1080 } });

  test('the page lays out identically at any scale; resizing refits without history or autosave', async ({
    page,
  }) => {
    const seeded = clone();
    seeded.document.nodes.s1.props.direction = 'row'; // side-by-side items, as in a row Section
    await seedStorage(page, JSON.stringify(seeded));
    const canvas = await openEditor(page);
    const layout = () =>
      canvas.evaluate((frame) => {
        const origin = frame.getBoundingClientRect();
        const scale = Number((frame as HTMLElement).dataset.scale);
        return [...frame.querySelectorAll('[data-node-id]')].map((node) => {
          const box = node.getBoundingClientRect();
          return [
            node.getAttribute('data-node-id'),
            Math.round((box.left - origin.left) / scale),
            Math.round((box.top - origin.top) / scale),
            Math.round(box.width / scale),
          ];
        });
      });
    await expect(canvas).toHaveAttribute('data-scale', '1');
    const unscaled = await layout();
    const stored = await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY);
    const status = await statusBar(page).textContent();

    await page.setViewportSize({ width: 1280, height: 720 });
    await expect.poll(() => scaleOf(canvas)).toBeLessThan(1);
    await expectFitted(page, 'Desktop', 'after resize to 1280');
    const scaled = await layout();
    expect(scaled.length).toBe(unscaled.length);
    scaled.forEach((row, i) => {
      const [, x, y, w] = row as [string, number, number, number];
      const [, x0, y0, w0] = unscaled[i] as [string, number, number, number];
      expect(Math.abs(x - x0)).toBeLessThanOrEqual(2);
      expect(Math.abs(y - y0)).toBeLessThanOrEqual(2);
      expect(Math.abs(w - w0)).toBeLessThanOrEqual(2);
    });

    await page.setViewportSize({ width: 1024, height: 768 });
    await expect.poll(() => scaleOf(canvas)).toBeLessThan(0.5);
    await page.setViewportSize({ width: 1920, height: 1080 });
    await expect(canvas).toHaveAttribute('data-scale', '1');

    await expect(undo(page)).toBeDisabled();
    await expect(statusBar(page)).toHaveText(status ?? '');
    expect(await page.evaluate((key) => localStorage.getItem(key), STORAGE_KEY)).toBe(stored);
  });

  test('the footer scale indicator: right side, clear of the status, outside the live region', async ({
    page,
  }) => {
    await seedStorage(page, JSON.stringify(SEEDED_DOCUMENT));
    await openEditor(page);
    for (const size of [
      { width: 1920, height: 1080 },
      { width: 1024, height: 768 },
    ]) {
      await page.setViewportSize(size);
      const footer = page.getByRole('contentinfo');
      await expect(indicator(page)).toBeVisible();
      const [box, status, foot] = await Promise.all([
        indicator(page).boundingBox(),
        statusBar(page).locator('span').boundingBox(),
        footer.boundingBox(),
      ]);
      if (!box || !status || !foot) throw new Error('not rendered');
      expect(box.y).toBeGreaterThanOrEqual(foot.y);
      expect(box.y + box.height).toBeLessThanOrEqual(foot.y + foot.height + 0.5);
      expect(box.x).toBeGreaterThan(status.x + status.width + 16); // no overlap with the status
      expect(box.x + box.width).toBeGreaterThan(size.width / 2); // right side
      // Leaves the bottom-right corner free for the Next.js dev indicator (measured ~16–48 px
      // from the right edge in development).
      expect(box.x + box.width).toBeLessThanOrEqual(size.width - 56);
      expect(await indicator(page).evaluate((el) => el.closest('[aria-live]'))).toBeNull();
      const unobscured = await indicator(page).evaluate((el) => {
        const r = el.getBoundingClientRect();
        return [r.left + 4, r.right - 4].every((x) => {
          const hit = document.elementFromPoint(x, r.top + r.height / 2);
          return hit !== null && (hit === el || el.contains(hit));
        });
      });
      expect(unobscured).toBe(true);
    }
  });
});

for (const viewport of [
  { width: 1280, height: 720 },
  { width: 1024, height: 768 },
]) {
  test.describe(`drag and drop at a fractional scale (${viewport.width} × ${viewport.height})`, () => {
    test.use({ viewport });

    test.beforeEach(async ({ page }) => {
      await seedStorage(page, JSON.stringify(SEEDED_DOCUMENT));
    });

    test('pointer: the side of a leaf decides before or after (midpoint)', async ({ page }) => {
      const canvas = await openEditor(page);
      expect(await scaleOf(canvas)).toBeLessThan(1);
      const text = canvas.locator('[data-node-id="t1"]');
      await pointerPickUp(page, handle(page, 'Heading: Welcome'));
      const upper = await center(text, 'top');
      await page.mouse.move(upper.x, upper.y, { steps: 8 });
      await expect(live(page)).toHaveText('Heading: Welcome, current position.');
      const lower = await center(text, 'bottom');
      await page.mouse.move(lower.x, lower.y, { steps: 8 });
      await expect(live(page)).toHaveText('Heading: Welcome, Section 1, position 2.');
      await page.mouse.up();
      await expect.poll(() => childIds(canvas, 's1')).toEqual(['t1', 'h1']);
    });

    test('pointer: into the empty Section, then a Section reorder through a root gap', async ({
      page,
    }) => {
      const canvas = await openEditor(page);
      expect(await scaleOf(canvas)).toBeLessThan(1);
      await pointerPickUp(page, handle(page, 'Text: Hello world'));
      const body = await center(canvas.locator('[data-drop-zone="section-body:s2"]'));
      await page.mouse.move(body.x, body.y, { steps: 8 });
      await page.mouse.up();
      await expect.poll(() => childIds(canvas, 's2')).toEqual(['t1']);

      await pointerPickUp(page, handle(page, 'Section 2'));
      const gap = await center(canvas.locator('[data-drop-zone="root-gap:0"]'));
      await page.mouse.move(gap.x, gap.y, { steps: 8 });
      await page.mouse.up();
      await expect.poll(() => sectionOrder(canvas)).toEqual(['s2', 's1']);
    });

    test('pointer: a library drop; keyboard: a move', async ({ page }) => {
      const canvas = await openEditor(page);
      await pointerPickUp(page, page.getByTestId('library-item-button'));
      const body = await center(canvas.locator('[data-drop-zone="section-body:s2"]'));
      await page.mouse.move(body.x, body.y, { steps: 8 });
      await page.mouse.up();
      await expect.poll(() => childIds(canvas, 's2')).toHaveLength(1);

      await handle(page, 'Heading: Welcome').focus();
      await page.keyboard.press('Space');
      await expect(live(page)).toContainText('current position');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Space');
      await expect.poll(() => childIds(canvas, 's1')).toEqual(['t1', 'h1']);
    });

    test('selection, node toolbar, undo/redo and persistence work in the scaled frame', async ({
      page,
    }) => {
      const canvas = await openEditor(page);
      expect(await scaleOf(canvas)).toBeLessThan(1);
      await selectTarget(canvas, 't1').click();
      await expect(canvas.locator('[data-node-id="t1"]')).toHaveAttribute('data-selected', 'true');
      await page
        .getByRole('toolbar', { name: 'Text: Hello world actions' })
        .getByRole('button', { name: 'Duplicate Text' })
        .click();
      await expect.poll(() => childIds(canvas, 's1')).toHaveLength(3);
      await undo(page).click();
      await expect.poll(() => childIds(canvas, 's1')).toEqual(['h1', 't1']);
      await page.getByRole('button', { name: 'Redo' }).click();
      await expect.poll(() => childIds(canvas, 's1')).toHaveLength(3);
      await expect(statusBar(page)).toHaveText('All changes saved');
      await page.reload();
      await expect.poll(() => childIds(canvas, 's1')).toHaveLength(3);
      expect(await scaleOf(canvas)).toBeLessThan(1);
    });
  });
}

test.describe('fit keeps genuine overflow and vertical scrolling', () => {
  test.use({ viewport: { width: 1024, height: 768 } });

  test('content wider than the frame still overflows visibly and scrolls (Tablet, scaled)', async ({
    page,
  }) => {
    const seeded = clone();
    // A 300 px margin plus 800 px of padding: the Section ends ~330 px past the 768 px frame,
    // more than the work area's free space around the scaled frame.
    seeded.document.nodes.s1.props.style.margin.left.value = 300;
    seeded.document.nodes.s1.props.style.padding.left.value = 400;
    seeded.document.nodes.s1.props.style.padding.right.value = 400;
    await seedStorage(page, JSON.stringify(seeded));
    const canvas = await openEditor(page);
    await chooseWidth(page, 'Tablet');
    expect(await scaleOf(canvas)).toBeLessThan(1);
    await expect(canvas).toHaveCSS('overflow-x', 'visible');
    const frame = await canvas.evaluate((el) => [el.scrollWidth, el.clientWidth]);
    expect(frame[0]).toBeGreaterThan(frame[1] ?? 0);
    const area = await page
      .getByRole('main', { name: 'Editor' })
      .evaluate((el) => [el.scrollWidth, el.clientWidth]);
    expect(area[0]).toBeGreaterThan(area[1] ?? 0); // genuine overflow is not hidden
  });

  test('a tall page scrolls vertically; the sizer matches the scaled height', async ({ page }) => {
    await seedStorage(page, JSON.stringify(tallDocument(40)));
    const canvas = await openEditor(page);
    const scale = await scaleOf(canvas);
    expect(scale).toBeLessThan(1);
    const sizes = await page.evaluate(() => {
      const area = document.querySelector('main')!; // present once the editor is open
      const frame = document.querySelector<HTMLElement>('[data-testid="canvas"]')!;
      const sizer = document.querySelector<HTMLElement>('[data-testid="canvas-sizer"]')!;
      return {
        sizer: sizer.getBoundingClientRect().height,
        frame: frame.getBoundingClientRect().height,
        scroll: [area.scrollHeight, area.clientHeight, area.scrollWidth, area.clientWidth],
      };
    });
    expect(Math.abs(sizes.sizer - sizes.frame)).toBeLessThanOrEqual(1);
    const [scrollHeight, clientHeight, scrollWidth, clientWidth] = sizes.scroll as number[];
    expect(scrollHeight).toBeGreaterThan(clientHeight ?? 0);
    expect(scrollWidth).toBeLessThanOrEqual(clientWidth ?? 0);
    const last = canvas.locator('[data-node-id="t41"]');
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeInViewport();
  });

  test('scroll is restored in page units when the window is resized during preview', async ({
    page,
  }) => {
    await seedStorage(page, JSON.stringify(tallDocument(40)));
    const canvas = await openEditor(page);
    const area = page.getByRole('main', { name: 'Editor' });
    const before = await scaleOf(canvas);
    await area.evaluate((el) => {
      el.scrollTop = 600;
    });
    const top = await area.evaluate((el) => el.scrollTop);
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.keyboard.press('Escape');
    const after = await scaleOf(canvas);
    expect(after).toBeGreaterThan(before);
    const [left, restored, max] = await area.evaluate((el) => [
      el.scrollLeft,
      el.scrollTop,
      el.scrollHeight - el.clientHeight,
    ]);
    expect(left).toBe(0);
    expect(
      Math.abs((restored ?? 0) - Math.min(Math.round((top / before) * after), max ?? 0)),
    ).toBeLessThanOrEqual(1);
  });
});
