import { act, fireEvent, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDoc } from '@/core/model/__fixtures__/builders';
import { updatePageSettings } from '@/core/model/operations';
import { serializeEnvelope } from '@/core/persistence/envelope';
import { STORAGE_KEY } from '@/core/persistence/storage';
import type { EditorStore } from '@/state/editorStore';
import { useEditorStore } from './EditorProvider';
import { StatusBar } from './StatusBar';
import { renderEditor } from './testing/renderEditor';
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
