import { readFile } from 'node:fs/promises';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { childIds, openEditor, settled } from './fixtures';

/**
 * NFR-5: the full journey (add → edit → reorder → undo → preview → export) by keyboard only.
 *
 * This spec never uses the mouse: no `click`, `hover`, `dragTo` or `page.mouse`, and no
 * programmatic `focus()`. Focus moves only with Tab / Shift+Tab (Option+Tab in WebKit, where
 * Safari's Tab skips buttons by default, as in the P9 inspector test), and controls are operated
 * with Enter, Space, arrows, Escape and the documented shortcuts (SPEC §7).
 */

let TAB = 'Tab';

/**
 * Presses Tab (or Shift+Tab) until `target` has focus, trying the preferred direction first and
 * then the other one; fails if the target is never reached by keyboard.
 */
async function tabTo(page: Page, target: Locator, backwards = false, limit = 150) {
  // No catch: an ambiguous or missing locator must fail loudly, not look "unfocused".
  const focused = () => target.evaluate((el) => el === document.activeElement);
  for (const reverse of [backwards, !backwards]) {
    const key = reverse ? `Shift+${TAB}` : TAB;
    for (let i = 0; i < limit; i += 1) {
      if (await focused()) return;
      await page.keyboard.press(key);
    }
  }
  if (await focused()) return;
  throw new Error(`never reached by keyboard: ${String(target)}`);
}

/** Focus is visible where the user is (WCAG 2.4.7). */
async function expectVisibleFocus(target: Locator) {
  await expect(target).toBeFocused();
  expect(await target.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
}

const canvasOf = (page: Page) => page.getByRole('region', { name: 'Canvas' });
const sectionId = async (page: Page) =>
  (await canvasOf(page)
    .locator('[data-node-type="section"]')
    .first()
    .getAttribute('data-node-id')) ?? '';
const typesIn = async (page: Page, section: string) => {
  const ids = await childIds(canvasOf(page), section);
  return Promise.all(
    ids.map(
      (id) =>
        canvasOf(page).locator(`[data-node-id="${id}"]`).first().getAttribute('data-node-type') ??
        '',
    ),
  );
};

test.describe('NFR-5 keyboard-only journey', () => {
  test('add → edit → reorder → undo/redo → preview → export, without a mouse', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(120_000); // one long journey; not a stability workaround
    TAB = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
    await openEditor(page);
    const section = await sectionId(page);

    // 1. Add a Heading, a Text and a Button from the library (Enter and Space).
    const addHeading = page.getByRole('button', { name: 'Add Heading', exact: true });
    await tabTo(page, addHeading);
    await expectVisibleFocus(addHeading);
    await page.keyboard.press('Enter');
    for (const name of ['Add Text', 'Add Button']) {
      const add = page.getByRole('button', { name, exact: true });
      await tabTo(page, add);
      await page.keyboard.press(name === 'Add Text' ? 'Space' : 'Enter');
    }
    await expect.poll(() => typesIn(page, section)).toEqual(['heading', 'text', 'button']);

    // 2. Select the Heading on the canvas and edit its text and padding; set the page title.
    const headingTarget = canvasOf(page).getByRole('button', {
      name: 'Heading: Heading',
      exact: true,
    });
    await tabTo(page, headingTarget, true);
    await expectVisibleFocus(headingTarget);
    await page.keyboard.press('Enter');
    await expect(headingTarget).toHaveAttribute('aria-pressed', 'true');
    const text = page.getByLabel('Text', { exact: true });
    await tabTo(page, text);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Keyboard page');
    const heading = canvasOf(page).getByRole('heading', { name: 'Keyboard page' });
    await expect(heading).toBeVisible();
    const paddingTop = page.getByLabel('Padding top', { exact: true });
    await tabTo(page, paddingTop);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('8');
    await expect(heading).toHaveCSS('padding-top', '8px');
    await page.keyboard.press('Escape'); // deselect: page settings appear, focus to the canvas
    const title = page.getByLabel('Page title');
    await tabTo(page, title);
    await page.keyboard.press('ControlOrMeta+a');
    await page.keyboard.type('Keyboard journey');
    await expect(title).toHaveValue('Keyboard journey');

    // 3a. Reorder by keyboard drag: the Button moves above the Text.
    const buttonHandle = page.getByRole('button', { name: 'Drag Button: Button', exact: true });
    await tabTo(page, buttonHandle, true);
    await expectVisibleFocus(buttonHandle);
    await page.keyboard.press('Space');
    await expect(page.getByTestId('dnd-live-region')).toContainText('current position');
    // Ordering barrier, not a sleep: dnd-kit attaches its key listener in a setTimeout(0)
    // (see `keyboardPickUp` in fixtures.ts).
    await page.evaluate(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('Space');
    await expect.poll(() => typesIn(page, section)).toEqual(['heading', 'button', 'text']);

    // 3b. Reorder with the move buttons: select the Text and move it up.
    const textTarget = canvasOf(page).getByRole('button', { name: 'Text: Text', exact: true });
    await tabTo(page, textTarget, true);
    await page.keyboard.press('Enter');
    const moveUp = page
      .getByRole('group', { name: 'Move Text', exact: true })
      .getByRole('button', { name: 'Move Text up' });
    await tabTo(page, moveUp);
    await expectVisibleFocus(moveUp);
    await page.keyboard.press('Enter');
    await expect.poll(() => typesIn(page, section)).toEqual(['heading', 'text', 'button']);

    // 4. Undo and redo with the shortcuts (focus is on a button, not in a text field).
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => typesIn(page, section)).toEqual(['heading', 'button', 'text']);
    await page.keyboard.press('ControlOrMeta+z');
    await expect.poll(() => typesIn(page, section)).toEqual(['heading', 'text', 'button']);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await expect.poll(() => typesIn(page, section)).toEqual(['heading', 'button', 'text']);

    // 5. Preview: open, switch to Mobile with the arrow keys, exit with Escape.
    const previewButton = page.getByRole('button', { name: 'Preview', exact: true });
    await tabTo(page, previewButton, true);
    await expectVisibleFocus(previewButton);
    await page.keyboard.press('Enter');
    const exitPreview = page.getByRole('button', { name: 'Exit preview' });
    await expect(exitPreview).toBeVisible();
    const checked = page.getByRole('radiogroup', { name: 'Preview width' }).getByRole('radio', {
      checked: true,
    });
    await tabTo(page, checked, true);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await expect(page.getByRole('radio', { name: 'Mobile' })).toBeChecked();
    await page.keyboard.press('Escape');
    await expect(exitPreview).toBeHidden();
    await expect(page.getByRole('radio', { name: 'Mobile' })).toBeChecked();

    // 6. Export HTML and JSON from the Export menu.
    for (const item of ['Export HTML', 'Export JSON']) {
      const exportButton = page.getByRole('button', { name: 'Export', exact: true });
      await tabTo(page, exportButton, true);
      await expectVisibleFocus(exportButton);
      const downloadPromise = page.waitForEvent('download');
      await page.keyboard.press('Enter');
      const menuItem = page.getByRole('menuitem', { name: item });
      await expect(menuItem).toBeVisible();
      // The open menu keeps focus on "Export"; Tab moves focus into the menu (to the item that
      // was last active), arrows move between items (observed P10 behaviour of the AntD
      // Dropdown, recorded in PLAN). rc-menu moves focus a frame after the key press, so every
      // key waits for focus to land before the next one: pressing ahead caused a wrong-item
      // export in Firefox during the P10 gate run.
      // Readiness, not a sleep: AntD handles Tab into the menu once its opening motion ends.
      await settled(page);
      await page.keyboard.press('Tab');
      const focusedItem = page.locator('[role="menuitem"]:focus');
      await expect(focusedItem).toHaveCount(1);
      if ((await focusedItem.textContent()) !== item) {
        await page.keyboard.press(item === 'Export HTML' ? 'ArrowDown' : 'ArrowUp');
      }
      await expect(menuItem).toBeFocused();
      await page.keyboard.press('Enter');
      const download = await downloadPromise;
      const content = await readFile((await download.path()) ?? '', 'utf8');
      if (item === 'Export HTML') {
        expect(download.suggestedFilename()).toMatch(/\.html$/);
        expect(content).toContain('<title>Keyboard journey</title>');
        expect(content).toContain('Keyboard page');
        expect(content).not.toContain('<script');
      } else {
        expect(download.suggestedFilename()).toMatch(/\.json$/);
        expect(JSON.parse(content).document.page.title).toBe('Keyboard journey');
      }
    }
  });
});
