import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDoc } from '@/core/model/__fixtures__/builders';
import { serializeEnvelope } from '@/core/persistence/envelope';
import { STORAGE_KEY } from '@/core/persistence/storage';
import { FONT_STACKS } from '@/core/style/cssValues';
import type { EditorStore } from '@/state/editorStore';
import { useEditorStore } from '../EditorProvider';
import { LibraryPanel } from '../LibraryPanel';
import { renderEditor } from '../testing/renderEditor';
import { Canvas } from './Canvas';
import { useEffect } from 'react';

/** s1: [h1, t1], s2: [] */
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
function StoreProbe() {
  const current = useEditorStore();
  useEffect(() => {
    store = current;
  });
  return null;
}

const setup = () =>
  renderEditor(
    <>
      <StoreProbe />
      <LibraryPanel />
      <Canvas />
    </>,
    { initial: { [STORAGE_KEY]: serializeEnvelope(doc, 'x') } },
  );

const selected = () => store!.getState().selection.selectedId;
const frame = (id: string) => document.querySelector<HTMLElement>(`[data-node-id="${id}"]`)!;
const selectTarget = (id: string) => frame(id).querySelector<HTMLElement>('[data-select-target]')!;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Canvas and NodeFrame (R2)', () => {
  it('renders sections and leaves with test hooks', () => {
    setup();
    const canvas = screen.getByRole('region', { name: 'Canvas' });
    expect(within(canvas).getAllByTestId('canvas-node')).toHaveLength(4);
    expect(frame('h1')).toHaveAttribute('data-node-type', 'heading');
  });

  it('the frame sets the page defaults shared with the HTML export (P8-D2)', () => {
    setup();
    const canvas = screen.getByRole('region', { name: 'Canvas' });
    // jsdom drops the quotes around multi-word family names; browsers keep them (checked in E2E).
    expect(canvas.style.fontFamily).toBe(FONT_STACKS.system.replace(/"/g, ''));
    expect(canvas.style.fontSize).toBe('14px');
    expect(canvas.style.lineHeight).toBe('normal');
    expect(canvas.style.color).toBe('rgba(0, 0, 0, 0.88)'); // #000000e0, as jsdom normalizes it
    expect(canvas.style.backgroundColor).toBe('rgb(255, 255, 255)');
  });

  it('has no nested interactive elements', () => {
    setup();
    act(() => {
      fireEvent.click(selectTarget('h1'));
    });
    const canvas = screen.getByRole('region', { name: 'Canvas' });
    for (const control of canvas.querySelectorAll('[role="button"], button, a[href]')) {
      expect(
        control.querySelector('[role="button"], button, a[href]'),
        control.outerHTML.slice(0, 80),
      ).toBeNull();
    }
  });

  it('clicking a leaf inside a section selects only the leaf', () => {
    setup();
    fireEvent.click(within(selectTarget('t1')).getByText('Text'));
    expect(selected()).toBe('t1');
  });

  it('selects a section by its header or a click on its own background', () => {
    setup();
    fireEvent.click(selectTarget('s2'));
    expect(selected()).toBe('s2');
    act(() => store!.getState().select(null));
    fireEvent.click(frame('s1').querySelector('section')!);
    expect(selected()).toBe('s1');
  });

  it('a click on the canvas background deselects; clicks on nodes never bubble into a parent', () => {
    setup();
    fireEvent.click(selectTarget('h1'));
    fireEvent.click(screen.getByRole('region', { name: 'Canvas' }));
    expect(selected()).toBeNull();
  });

  it('selects with the keyboard (Enter and Space) and exposes the selected state', () => {
    setup();
    fireEvent.keyDown(selectTarget('t1'), { key: 'Enter' });
    expect(selected()).toBe('t1');
    expect(selectTarget('t1')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.keyDown(selectTarget('s1'), { key: ' ' });
    expect(selected()).toBe('s1');
    expect(selectTarget('t1')).toHaveAttribute('aria-pressed', 'false');
  });

  it('labels select targets by type and content', () => {
    setup();
    expect(selectTarget('h1')).toHaveAccessibleName('Heading: Heading');
    expect(selectTarget('s2')).toHaveAccessibleName('Section 2');
  });

  describe('node toolbar actions', () => {
    const toolbar = (id: string) => within(frame(id)).getByRole('toolbar');

    it('appears only on the selected node', () => {
      setup();
      expect(screen.queryByRole('toolbar')).toBeNull();
      fireEvent.click(selectTarget('h1'));
      expect(screen.getAllByRole('toolbar')).toHaveLength(1);
    });

    it('moves a leaf down without selecting the parent, and keeps focus on it', () => {
      setup();
      fireEvent.click(selectTarget('h1'));
      fireEvent.click(within(toolbar('h1')).getByRole('button', { name: 'Move Heading down' }));
      const section = store!.getState().history.present.nodes.s1;
      expect(section?.type === 'section' && section.children).toEqual(['t1', 'h1']);
      expect(selected()).toBe('h1');
      expect(document.activeElement).toBe(selectTarget('h1'));
    });

    it('disables impossible moves', () => {
      setup();
      fireEvent.click(selectTarget('h1'));
      expect(within(toolbar('h1')).getByRole('button', { name: 'Move Heading up' })).toBeDisabled();
      fireEvent.click(selectTarget('s2'));
      expect(
        within(toolbar('s2')).getByRole('button', { name: 'Move Section down' }),
      ).toBeDisabled();
    });

    it('duplicates and focuses the copy', () => {
      setup();
      fireEvent.click(selectTarget('t1'));
      fireEvent.click(within(toolbar('t1')).getByRole('button', { name: 'Duplicate Text' }));
      const copy = selected()!;
      expect(copy).not.toBe('t1');
      expect(document.activeElement).toBe(selectTarget(copy));
    });

    it('deletes, repairs the selection and moves focus to it', () => {
      setup();
      fireEvent.click(selectTarget('h1'));
      fireEvent.click(within(toolbar('h1')).getByRole('button', { name: 'Delete Heading' }));
      expect(store!.getState().history.present.nodes.h1).toBeUndefined();
      expect(selected()).toBe('t1');
      expect(document.activeElement).toBe(selectTarget('t1'));
    });

    it('moves focus to the canvas when nothing remains selected', () => {
      setup();
      fireEvent.click(selectTarget('s2'));
      fireEvent.click(within(toolbar('s2')).getByRole('button', { name: 'Delete Section' }));
      fireEvent.click(selectTarget('s1'));
      fireEvent.click(within(toolbar('s1')).getByRole('button', { name: 'Delete Section' }));
      expect(selected()).toBeNull();
      expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Canvas' }));
    });
  });
});

describe('LibraryPanel click-to-add (SPEC §8.5)', () => {
  it('adds at the end of the last section with nothing selected, then selects and focuses it', () => {
    setup();
    fireEvent.click(screen.getByRole('button', { name: 'Add Image' }));
    const id = selected()!;
    const s2 = store!.getState().history.present.nodes.s2;
    expect(s2?.type === 'section' && s2.children).toEqual([id]);
    expect(document.activeElement).toBe(selectTarget(id));
  });

  it('adds after the selected leaf', () => {
    setup();
    fireEvent.click(selectTarget('h1'));
    fireEvent.click(screen.getByRole('button', { name: 'Add Button' }));
    const s1 = store!.getState().history.present.nodes.s1;
    expect(s1?.type === 'section' && s1.children).toEqual(['h1', selected(), 't1']);
  });

  it('adds a section after the selected section', () => {
    setup();
    fireEvent.click(selectTarget('s1'));
    fireEvent.click(screen.getByRole('button', { name: 'Add Section' }));
    expect(store!.getState().history.present.rootIds).toEqual(['s1', selected(), 's2']);
  });
});
