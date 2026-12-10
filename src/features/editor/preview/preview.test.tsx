import { act, fireEvent, screen, within } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDoc } from '@/core/model/__fixtures__/builders';
import { serializeEnvelope } from '@/core/persistence/envelope';
import { STORAGE_KEY } from '@/core/persistence/storage';
import type { EditorStore } from '@/state/editorStore';
import { EditorDndProvider } from '../../dnd/EditorDndProvider';
import { EditorLayout } from '../EditorLayout';
import { useEditorStore } from '../EditorProvider';
import { renderEditor } from '../testing/renderEditor';
import { BREAKPOINTS } from './breakpoints';

/** s1: [h1, t1]; s2: [] */
const doc = buildDoc([
  {
    id: 's1',
    children: [
      { id: 'h1', type: 'heading' },
      { id: 't1', type: 'text' },
    ],
  },
  { id: 's2' },
]);

let store: EditorStore | undefined;
function Probe() {
  const current = useEditorStore();
  useEffect(() => {
    store = current;
  });
  return null;
}

const setup = (document = doc) =>
  renderEditor(
    <EditorDndProvider>
      <Probe />
      <EditorLayout />
    </EditorDndProvider>,
    { initial: { [STORAGE_KEY]: serializeEnvelope(document, 'x') } },
  );

const state = () => store!.getState();
const canvas = () => screen.getByRole('region', { name: 'Canvas' });
const workArea = () => screen.getByRole('main', { name: 'Editor' });
const button = (name: string) => screen.getByRole('button', { name });
const radio = (name: string) => screen.getByRole('radio', { name });
const enterPreview = () => fireEvent.click(button('Preview'));
const key = (init: KeyboardEventInit) =>
  act(() => {
    fireEvent.keyDown(document.activeElement ?? document.body, init);
    vi.advanceTimersByTime(1);
  });

/** jsdom has no layout: give the work area a scrollable size. */
function scrollableWorkArea(size: { width: number; height: number }) {
  const element = workArea();
  Object.defineProperty(element, 'clientWidth', { configurable: true, value: 500 });
  Object.defineProperty(element, 'clientHeight', { configurable: true, value: 400 });
  Object.defineProperty(element, 'scrollWidth', { configurable: true, value: size.width });
  Object.defineProperty(element, 'scrollHeight', { configurable: true, value: size.height });
  return element;
}

// Full-layout renders: same documented budget as EditorDndProvider.test.tsx (cold AntD render
// under parallel coverage load). Assertions are unaffected.
vi.setConfig({ testTimeout: 15_000 });

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  store = undefined;
});

describe('breakpoints (SPEC §10.1)', () => {
  it('are Desktop 1280, Tablet 768, Mobile 375, in that order', () => {
    expect(BREAKPOINTS.map(({ id, label, width }) => [id, label, width])).toEqual([
      ['desktop', 'Desktop', 1280],
      ['tablet', 'Tablet', 768],
      ['mobile', 'Mobile', 375],
    ]);
  });
});

describe('breakpoint selector and canvas frame (FR-13, P7-D2, P7-D7)', () => {
  it('starts on Desktop; choosing Mobile resizes the frame without a history entry', () => {
    setup();
    const group = screen.getByRole('radiogroup', { name: 'Preview width' });
    expect(within(group).getAllByRole('radio')).toHaveLength(3);
    expect(radio('Desktop')).toBeChecked();
    expect(canvas()).toHaveStyle({ width: '1280px' });

    fireEvent.click(radio('Mobile'));
    expect(state().ui.breakpoint).toBe('mobile');
    expect(canvas()).toHaveStyle({ width: '375px' });
    fireEvent.click(radio('Tablet'));
    expect(canvas()).toHaveStyle({ width: '768px' });
    expect(state().history.past).toHaveLength(0);
    expect(button('Undo')).toBeDisabled();
  });

  it('frame: no inner padding, no clipping, no transform; base stylesheet rendered once', () => {
    setup();
    expect(canvas().style.padding).toBe('0px');
    expect(canvas().style.overflow).toBe('visible');
    expect(canvas().style.transform).toBe('');
    const styles = canvas().querySelectorAll('style');
    expect(styles).toHaveLength(1);
    expect(styles[0]?.textContent).toContain(':where(.aiwb-canvas, .aiwb-canvas *)');
  });

  it('options are device icons named Desktop, Tablet and Mobile, each with a tooltip', () => {
    setup();
    for (const { label, width } of BREAKPOINTS) {
      const option = radio(label).closest('label')!; // AntD wraps each radio in its label
      expect(option.textContent?.trim()).toBe(''); // icon only, no visible text
      expect(within(option).getByRole('img', { name: label })).toBeInTheDocument();
      act(() => {
        fireEvent.mouseEnter(option);
        vi.advanceTimersByTime(500);
      });
      expect(screen.getByRole('tooltip', { name: `${label} (${width} px)` })).toBeInTheDocument();
    }
  });

  it('nothing is focused on mount (StrictMode)', () => {
    setup();
    expect(document.activeElement).toBe(document.body);
  });
});

describe('preview mode (FR-14, P7-D4, P7-D5)', () => {
  it('renders content only: no frames, handles, toolbars, drop zones or select targets', () => {
    setup();
    act(() => state().select('h1'));
    enterPreview();
    expect(state().ui.mode).toBe('preview');
    expect(within(canvas()).getByRole('heading', { name: 'Heading' })).toBeInTheDocument();
    for (const selector of [
      '[data-node-id]',
      '[data-select-target]',
      '[data-drag-handle]',
      '[data-drop-zone]',
      '[data-node-toolbar]',
    ]) {
      expect(canvas().querySelector(selector), selector).toBeNull();
    }
    expect(state().selection.selectedId).toBe('h1'); // kept, just not shown
  });

  it('hides the panels (display none + inert) and swaps the toolbar for the preview bar', () => {
    setup();
    enterPreview();
    for (const name of ['Component library', 'Properties']) {
      const panel = document.querySelector<HTMLElement>(`[aria-label="${name}"]`)!;
      expect(panel).not.toBeVisible();
      expect(panel).toHaveAttribute('inert');
    }
    expect(screen.queryByRole('toolbar', { name: 'Editor actions' })).toBeNull();
    const bar = screen.getByRole('toolbar', { name: 'Preview actions' });
    expect(within(bar).getByRole('radiogroup', { name: 'Preview width' })).toBeInTheDocument();
    expect(document.activeElement).toBe(within(bar).getByRole('button', { name: 'Exit preview' }));
  });

  it('the preview bar keeps the header groups: title | width | Exit preview', () => {
    setup();
    enterPreview();
    const bar = screen.getByRole('toolbar', { name: 'Preview actions' });
    const group = (name: string) =>
      bar.querySelector<HTMLElement>(`[data-header-group="${name}"]`)!;
    expect(within(group('start')).getByRole('heading', { level: 1 })).toBeInTheDocument();
    expect(within(group('center')).getByRole('radiogroup', { name: 'Preview width' })).toBeTruthy();
    expect(within(group('end')).getByRole('button', { name: 'Exit preview' })).toBeTruthy();
  });

  it('a breakpoint chosen in preview is kept on exit, with the selection', () => {
    setup();
    act(() => state().select('t1'));
    enterPreview();
    fireEvent.click(radio('Mobile'));
    expect(canvas()).toHaveStyle({ width: '375px' });
    fireEvent.click(button('Exit preview'));
    expect(state().ui).toMatchObject({ mode: 'edit', breakpoint: 'mobile' });
    expect(radio('Mobile')).toBeChecked();
    expect(state().selection.selectedId).toBe('t1');
    expect(document.activeElement).toBe(button('Preview'));
  });

  it('Esc exits preview without deselecting and focuses "Preview"', () => {
    setup();
    act(() => state().select('t1'));
    enterPreview();
    key({ key: 'Escape', code: 'Escape' });
    expect(state().ui.mode).toBe('edit');
    expect(state().selection.selectedId).toBe('t1');
    expect(document.activeElement).toBe(button('Preview'));
    // In edit mode Esc still deselects (P5 behaviour unchanged).
    key({ key: 'Escape', code: 'Escape' });
    expect(state().selection.selectedId).toBeNull();
  });

  it('is read-only: editing shortcuts and canvas clicks change nothing', () => {
    setup();
    act(() => state().select('t1'));
    act(() =>
      state().applyEdit((d) => ({ ok: true, value: { ...d, page: { ...d.page, title: 'T' } } })),
    );
    enterPreview();
    const before = state().history;
    key({ key: 'Delete', code: 'Delete' });
    key({ key: 'd', code: 'KeyD', ctrlKey: true });
    key({ key: 'z', code: 'KeyZ', ctrlKey: true });
    fireEvent.click(canvas());
    fireEvent.click(within(canvas()).getByRole('heading', { name: 'Heading' }));
    expect(state().history).toBe(before);
    expect(state().selection.selectedId).toBe('t1');
    expect(state().ui.mode).toBe('preview');
  });

  it('a linked Button never navigates in preview: no link, and a click changes nothing (P7 F5)', () => {
    const linked = buildDoc([{ id: 's1', children: [{ id: 'b1', type: 'button' }] }]);
    const b1 = linked.nodes.b1;
    if (b1?.type !== 'button') throw new Error('fixture');
    linked.nodes.b1 = {
      ...b1,
      props: { ...b1.props, label: 'Go', href: 'https://example.com/', openInNewTab: true },
    };
    setup(linked);
    enterPreview();
    const before = state();
    const href = window.location.href;
    expect(within(canvas()).queryByRole('link')).toBeNull();
    expect(canvas().querySelector('a, [href]')).toBeNull();
    fireEvent.click(within(canvas()).getByText('Go'));
    expect(window.location.href).toBe(href);
    expect(state().history).toBe(before.history);
    expect(state().ui.mode).toBe('preview');
  });

  it('an empty page previews as an empty frame', () => {
    setup(buildDoc([]));
    enterPreview();
    expect(canvas().children).toHaveLength(1); // only the base <style>
  });

  it('keeps an in-progress (invalid) property draft across the round trip', () => {
    setup();
    act(() => state().select('h1'));
    const fontSize = screen.getByRole('spinbutton', { name: 'Font size' });
    fireEvent.change(fontSize, { target: { value: '4' } });
    expect(screen.getByText(/out of range for fontSize/)).toBeInTheDocument();
    enterPreview();
    fireEvent.click(button('Exit preview'));
    expect(screen.getByRole('spinbutton', { name: 'Font size' })).toHaveValue('4');
    expect(screen.getByText(/out of range for fontSize/)).toBeInTheDocument();
  });
});

describe('scroll restoration (P7-D6)', () => {
  it('saves both scroll positions, shows preview from the top-left and restores them', () => {
    setup();
    const area = scrollableWorkArea({ width: 1400, height: 3000 });
    area.scrollLeft = 300;
    area.scrollTop = 900;
    enterPreview();
    expect([area.scrollLeft, area.scrollTop]).toEqual([0, 0]);
    area.scrollTop = 120; // scrolling inside preview does not matter
    fireEvent.click(button('Exit preview'));
    expect([area.scrollLeft, area.scrollTop]).toEqual([300, 900]);
  });

  it('clamps the restored positions to the current valid range', () => {
    setup();
    const area = scrollableWorkArea({ width: 1400, height: 3000 });
    area.scrollLeft = 800;
    area.scrollTop = 2500;
    enterPreview();
    fireEvent.click(radio('Mobile')); // the edit-mode page is now narrower and shorter
    scrollableWorkArea({ width: 600, height: 1000 });
    fireEvent.click(button('Exit preview'));
    expect([area.scrollLeft, area.scrollTop]).toEqual([100, 600]);
  });
});

describe('auto-fit scale (P7-D9; jsdom has no layout, so sizes are stubbed)', () => {
  /** The work area's padding is 24 px on each side, so its content width is `width - 48`. */
  function sizedWorkArea(width: number, height = 400, scroll = { width, height: 5000 }) {
    const element = workArea();
    Object.defineProperty(element, 'clientWidth', { configurable: true, value: width });
    Object.defineProperty(element, 'clientHeight', { configurable: true, value: height });
    Object.defineProperty(element, 'scrollWidth', { configurable: true, value: scroll.width });
    Object.defineProperty(element, 'scrollHeight', { configurable: true, value: scroll.height });
    return element;
  }
  const sizer = () => screen.getByTestId('canvas-sizer');
  const indicator = () => screen.getByTestId('canvas-scale');

  it('starts unscaled; the footer shows 100% outside the live status region', () => {
    setup();
    expect(canvas().style.transform).toBe('');
    expect(indicator()).toHaveTextContent('Canvas 100%');
    const footer = screen.getByRole('contentinfo');
    expect(footer).toContainElement(indicator());
    expect(within(footer).getByRole('status')).not.toContainElement(indicator());
    expect(indicator().closest('[aria-live]')).toBeNull();
  });

  it('scales the frame down to the work area, keeping its logical width; never up', () => {
    setup();
    sizedWorkArea(740); // 692 px available
    fireEvent.click(radio('Tablet'));
    expect(canvas()).toHaveStyle({ width: '768px' }); // logical width unchanged
    expect(canvas().style.transform).toBe('scale(0.901)');
    expect(canvas()).toHaveAttribute('data-scale', '0.901');
    expect(Number.parseFloat(sizer().style.width)).toBeCloseTo(768 * 0.901, 3);
    expect(indicator()).toHaveTextContent('Canvas 90%');

    fireEvent.click(radio('Mobile')); // 375 fits: no upscaling
    expect(canvas().style.transform).toBe('');
    expect(canvas()).toHaveAttribute('data-scale', '1');
    expect(indicator()).toHaveTextContent('Canvas 100%');
  });

  it('recalculates when preview hides the panels, and again on exit', () => {
    setup();
    sizedWorkArea(740);
    fireEvent.click(radio('Tablet'));
    expect(canvas()).toHaveAttribute('data-scale', '0.901');
    sizedWorkArea(1280); // the panels are hidden in preview: more room
    enterPreview();
    expect(canvas()).toHaveAttribute('data-scale', '1');
    sizedWorkArea(740);
    fireEvent.click(button('Exit preview'));
    expect(canvas()).toHaveAttribute('data-scale', '0.901');
  });

  it('scale changes create no history entry and do not mark the page unsaved', () => {
    setup();
    const saveStatus = () => within(screen.getByRole('contentinfo')).getByRole('status');
    const status = saveStatus().textContent;
    sizedWorkArea(740);
    fireEvent.click(radio('Tablet'));
    sizedWorkArea(1000);
    enterPreview();
    fireEvent.click(button('Exit preview'));
    expect(state().history.past).toHaveLength(0);
    expect(saveStatus().textContent).toBe(status);
    expect(state().persistence.status).not.toBe('dirty');
  });

  it('restores the vertical scroll in page units when the scale changed meanwhile', () => {
    setup();
    const area = sizedWorkArea(740); // Desktop: scale 0.54
    fireEvent.click(radio('Tablet'));
    fireEvent.click(radio('Desktop'));
    expect(canvas()).toHaveAttribute('data-scale', '0.54');
    area.scrollTop = 540; // 1000 page px at 54%
    enterPreview();
    sizedWorkArea(1328); // the window grew during preview: Desktop now fits at 100%
    fireEvent.click(button('Exit preview'));
    expect(canvas()).toHaveAttribute('data-scale', '1');
    expect(area.scrollTop).toBe(1000);
  });
});

describe('drag guard (P7-D5, P7-D7; P6 rules unchanged)', () => {
  const pickUp = (name: string) => {
    const handle = screen.getByRole('button', { name: `Drag ${name}` });
    act(() => handle.focus());
    key({ code: 'Space', key: ' ' });
  };
  const viewControls = () => [
    radio('Desktop'),
    radio('Tablet'),
    radio('Mobile'),
    button('Preview'),
  ];

  it('disables the breakpoint selector and "Preview" during a drag; a drop restores them', () => {
    setup();
    pickUp('Heading: Heading');
    for (const control of viewControls()) expect(control).toBeDisabled();
    key({ code: 'ArrowDown', key: 'ArrowDown' });
    key({ code: 'Space', key: ' ' });
    expect(state().history.past).toHaveLength(1); // the drop itself still works
    for (const control of viewControls()) expect(control).toBeEnabled();
  });

  it('a cancelled drag restores them too', () => {
    setup();
    pickUp('Heading: Heading');
    key({ code: 'Escape', key: 'Escape' });
    for (const control of viewControls()) expect(control).toBeEnabled();
    expect(state().ui).toMatchObject({ breakpoint: 'desktop', mode: 'edit' });
  });

  it('unmounting mid-drag leaves the store unchanged', () => {
    const { unmount } = setup();
    pickUp('Heading: Heading');
    const before = state();
    unmount();
    expect(state().ui).toEqual(before.ui);
    expect(state().history).toBe(before.history);
  });
});

// Regression for the independent P7 review (finding F1): SPEC §10.5 keeps the persistence
// banner actions usable in preview, and a confirmed load shows the new page in preview.
describe('persistence banners in preview (SPEC §10.5 exceptions)', () => {
  /** Only a text node, so its preview has no heading while `doc` has one. */
  const newer = buildDoc([{ id: 'x1', children: [{ id: 'x2', type: 'text' }] }]);
  const externalChange = () =>
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }));
    });
  /** Fake timers: advance them so AntD dialogs open and close. */
  const clickAndFlush = async (name: string) => {
    fireEvent.click(button(name));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(200);
    });
  };

  it('"Load newer version" works in preview and the preview shows the new page', async () => {
    const { storage } = setup();
    enterPreview();
    expect(canvas().querySelector('h2')).not.toBeNull(); // the original heading, in preview
    externalChange();
    storage.entries.set(STORAGE_KEY, serializeEnvelope(newer, 'y'));
    // Usable, not just present: never inside the inert (hidden) editor panels.
    expect(button('Load newer version').closest('[inert]')).toBeNull();

    await clickAndFlush('Load newer version');
    await clickAndFlush('Replace my page');

    expect(state().ui.mode).toBe('preview');
    expect(state().history.present).toEqual(newer);
    expect(state().persistence.externalChange).toBe(false);
    expect(canvas().querySelector('h2')).toBeNull();
    expect(canvas().querySelector('p')).not.toBeNull();
  });

  it('"Keep mine" works in preview and leaves the page unchanged', async () => {
    setup();
    enterPreview();
    externalChange();
    expect(screen.getByText(/changed in another tab/)).toBeInTheDocument();
    expect(button('Keep mine').closest('[inert]')).toBeNull();

    await clickAndFlush('Keep mine');

    expect(state().ui.mode).toBe('preview');
    expect(state().history.present).toEqual(doc);
    expect(state().persistence.externalChange).toBe(false);
    expect(screen.queryByText(/changed in another tab/)).toBeNull();
  });
});
