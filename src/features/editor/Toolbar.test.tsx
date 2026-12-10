import { act, fireEvent, screen, within } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDoc } from '@/core/model/__fixtures__/builders';
import { updatePageSettings } from '@/core/model/operations';
import { serializeEnvelope } from '@/core/persistence/envelope';
import { STORAGE_KEY } from '@/core/persistence/storage';
import type { EditorStore } from '@/state/editorStore';
import { useEditorStore } from './EditorProvider';
import { ImportExportButtons } from '../persistence/ImportExportButtons';
import { StatusBar } from './StatusBar';
import { renderEditor, settleInspector } from './testing/renderEditor';
import { Toolbar } from './Toolbar';

const doc = buildDoc([{ id: 's1', children: [{ id: 'h1', type: 'heading' }] }]);

let store: EditorStore | undefined;
function Probe() {
  const current = useEditorStore();
  useEffect(() => {
    store = current;
  });
  return null;
}

const setup = () =>
  renderEditor(
    <>
      <Probe />
      <Toolbar />
      <StatusBar />
    </>,
    { initial: { [STORAGE_KEY]: serializeEnvelope(doc, 'x') } },
  );
const button = (name: string) => screen.getByRole('button', { name });
const editTitle = (title = 'Changed') =>
  act(() => {
    store!.getState().applyEdit((d) => updatePageSettings(d, { title }));
  });

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Toolbar', () => {
  it('enables undo/redo, duplicate and delete only when they can act', () => {
    setup();
    expect(button('Undo')).toBeDisabled();
    expect(button('Redo')).toBeDisabled();
    expect(button('Duplicate')).toBeDisabled();
    expect(button('Delete')).toBeDisabled();
    editTitle();
    expect(button('Undo')).toBeEnabled();
    fireEvent.click(button('Undo'));
    expect(store!.getState().history.present.page.title).toBe('Untitled page');
    expect(button('Redo')).toBeEnabled();
    act(() => store!.getState().select('h1'));
    expect(button('Duplicate')).toBeEnabled();
    fireEvent.click(button('Delete'));
    expect(store!.getState().history.present.nodes.h1).toBeUndefined();
  });

  it('Duplicate copies the selected node after itself and selects the copy (P7 review F4)', () => {
    setup();
    act(() => store!.getState().select('h1'));
    fireEvent.click(button('Duplicate'));
    const state = store!.getState();
    const section = state.history.present.nodes.s1;
    const children = section?.type === 'section' ? section.children : [];
    expect(children).toHaveLength(2);
    expect(children[0]).toBe('h1');
    expect(state.selection.selectedId).toBe(children[1]);
    expect(state.history.past).toHaveLength(1);
  });

  it('standalone, "Preview" switches the store to preview mode (P7 review F4)', () => {
    setup(); // no onPreview prop: the toolbar's own fallback is used
    fireEvent.click(button('Preview'));
    expect(store!.getState().ui.mode).toBe('preview');
    expect(store!.getState().history.past).toHaveLength(0); // not a document edit
  });

  describe('Reset (FR-19, R6)', () => {
    /** Fake timers are active: advance them so the dialog opens/closes (findBy* would poll forever). */
    const flush = () =>
      act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });
    const openReset = async () => {
      fireEvent.click(button('New page'));
      await flush();
      return screen.getByRole('dialog');
    };

    it('cancel leaves document, history, selection, persistence and storage unchanged', async () => {
      const { storage } = setup();
      editTitle();
      act(() => store!.getState().select('h1'));
      await settleInspector(); // 300 ms: the total stays inside the 800 ms autosave debounce
      const before = store!.getState();
      const log = [...storage.log];
      await openReset();
      fireEvent.click(button('Cancel'));
      await flush(); // 400 ms in total: still inside the 800 ms autosave debounce
      expect(store!.getState()).toBe(before);
      expect(storage.log).toEqual(log);
    });

    it('OK replaces the document and clears history', async () => {
      setup();
      editTitle();
      await openReset();
      fireEvent.click(button('Start new page'));
      await flush();
      expect(store!.getState().history.past).toEqual([]);
      expect(store!.getState().history.present.nodes.h1).toBeUndefined();
    });

    it('OK after the document changed while the dialog was open does nothing and says so', async () => {
      setup();
      await openReset();
      editTitle('Changed meanwhile');
      const before = store!.getState().history;
      fireEvent.click(button('Start new page'));
      await flush();
      expect(store!.getState().history).toBe(before);
      expect(screen.getByText(/changed while the dialog was open/)).toBeInTheDocument();
    });
  });
});

describe('compact toolbar layout (P7 review refinement)', () => {
  const group = (name: 'start' | 'center' | 'end') =>
    screen
      .getByRole('toolbar', { name: 'Editor actions' })
      .querySelector<HTMLElement>(`[data-header-group="${name}"]`)!;
  const hover = (element: HTMLElement) =>
    act(() => {
      fireEvent.mouseEnter(element);
      vi.advanceTimersByTime(500);
    });

  it('groups the controls: history and node actions | width | file actions and Preview', () => {
    renderEditor(<Toolbar extra={<ImportExportButtons />} />, {
      initial: { [STORAGE_KEY]: serializeEnvelope(doc, 'x') },
    });
    const names = (element: HTMLElement) =>
      within(element)
        .getAllByRole('button')
        .map((control) => control.getAttribute('aria-label') ?? control.textContent?.trim());
    expect(names(group('start'))).toEqual(['Undo', 'Redo', 'Duplicate', 'Delete']);
    expect(within(group('center')).getByRole('radiogroup', { name: 'Preview width' })).toBeTruthy();
    expect(names(group('end'))).toEqual(['Import JSON', 'Export', 'New page', 'Preview']);
  });

  it('Undo, Redo, Duplicate and Delete are icon-only, with accessible names and tooltips', () => {
    setup();
    for (const name of ['Undo', 'Redo', 'Duplicate', 'Delete']) {
      expect(button(name).textContent?.trim()).toBe('');
      expect(button(name).querySelector('svg')).not.toBeNull();
    }
    editTitle();
    act(() => store!.getState().select('h1'));
    const tooltips: Record<string, RegExp> = {
      Undo: /^Undo \(Ctrl\/⌘ \+ Z\)$/,
      Duplicate: /^Duplicate \(Ctrl\/⌘ \+ D\)$/,
      Delete: /^Delete \(Delete\)$/,
    };
    for (const [name, text] of Object.entries(tooltips)) {
      hover(button(name));
      expect(screen.getByRole('tooltip', { name: text })).toBeInTheDocument();
    }
    fireEvent.click(button('Undo'));
    hover(button('Redo'));
    expect(
      screen.getByRole('tooltip', { name: /^Redo \(Ctrl\/⌘ \+ Shift \+ Z\)$/ }),
    ).toBeInTheDocument();
  });

  it('Preview is the primary action and keeps its visible label', () => {
    renderEditor(<Toolbar extra={<ImportExportButtons />} />, {
      initial: { [STORAGE_KEY]: serializeEnvelope(doc, 'x') },
    });
    expect(button('Preview')).toHaveClass('ant-btn-primary');
    expect(button('Preview')).toHaveTextContent('Preview');
    for (const name of ['Import JSON', 'Export', 'New page']) {
      expect(button(name)).not.toHaveClass('ant-btn-primary');
    }
  });
});

describe('StatusBar (FR-15)', () => {
  it('reports the save status politely', () => {
    const { storage } = setup();
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('All changes saved');
    editTitle();
    expect(status).toHaveTextContent('Unsaved changes');
    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(status).toHaveTextContent('All changes saved');
    storage.fail.write = 'quotaExceeded';
    editTitle('Again');
    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(status).toHaveTextContent('Save failed');
  });
});
