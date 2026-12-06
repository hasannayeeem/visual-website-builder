import { act, fireEvent, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDoc } from '@/core/model/__fixtures__/builders';
import { updatePageSettings } from '@/core/model/operations';
import { serializeEnvelope } from '@/core/persistence/envelope';
import { STORAGE_KEY } from '@/core/persistence/storage';
import type { EditorStore } from '@/state/editorStore';
import { Canvas } from '../canvas/Canvas';
import { useDialogs, useEditorStore } from '../EditorProvider';
import { renderEditor } from '../testing/renderEditor';
import { useEditorShortcuts } from './useEditorShortcuts';

const doc = buildDoc([
  {
    id: 's1',
    children: [
      { id: 'h1', type: 'heading' },
      { id: 't1', type: 'text' },
    ],
  },
]);

let store: EditorStore | undefined;
let dialogResults: boolean[] = [];

/** Fake timers are active: advance them so AntD dialogs open/close (findBy* would poll forever). */
const flush = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(300);
  });
function Harness() {
  useEditorShortcuts();
  const current = useEditorStore();
  const { confirm } = useDialogs();
  useEffect(() => {
    store = current;
  });
  return (
    <>
      <input aria-label="Some field" />
      {/* A closed AntD popup (AntD marks it "-hidden"); targets inside it still own their keys. */}
      <div className="ant-select-dropdown ant-select-dropdown-hidden">
        <span tabIndex={-1}>popup option</span>
      </div>
      <button
        type="button"
        onClick={async () => {
          dialogResults.push(await confirm({ title: 'Sure?', okText: 'Yes' }));
        }}
      >
        open dialog
      </button>
      <Canvas />
    </>
  );
}

const setup = () => {
  renderEditor(<Harness />, { initial: { [STORAGE_KEY]: serializeEnvelope(doc, 'x') } });
  act(() => store!.getState().select('h1'));
};
const key = (init: KeyboardEventInit, target: EventTarget = document.body) => {
  const event = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...init });
  act(() => {
    target.dispatchEvent(event);
  });
  return event;
};
const section = () => {
  const node = store!.getState().history.present.nodes.s1;
  return node?.type === 'section' ? node.children : [];
};
const editTitle = () =>
  act(() => {
    store!.getState().applyEdit((d) => updatePageSettings(d, { title: 'Changed' }));
  });

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('useEditorShortcuts (SPEC §7, R4, P5-D5)', () => {
  it('Cmd/Ctrl+Z undoes; Cmd/Ctrl+Shift+Z and Ctrl+Y redo', () => {
    setup();
    editTitle();
    key({ key: 'z', metaKey: true });
    expect(store!.getState().history.present.page.title).toBe('Untitled page');
    key({ key: 'Z', ctrlKey: true, shiftKey: true });
    expect(store!.getState().history.present.page.title).toBe('Changed');
    key({ key: 'z', ctrlKey: true });
    key({ key: 'y', ctrlKey: true });
    expect(store!.getState().history.present.page.title).toBe('Changed');
  });

  it('Delete and Backspace delete the selected node', () => {
    setup();
    key({ key: 'Delete' });
    expect(section()).toEqual(['t1']);
    key({ key: 'Backspace' });
    expect(section()).toEqual([]);
  });

  it('Cmd/Ctrl+D duplicates and prevents the browser default only when it acts', () => {
    setup();
    const event = key({ key: 'd', ctrlKey: true });
    expect(section()).toHaveLength(3);
    expect(event.defaultPrevented).toBe(true);
    act(() => store!.getState().select(null));
    expect(key({ key: 'd', ctrlKey: true }).defaultPrevented).toBe(false);
  });

  it('Esc deselects and moves focus to the canvas, even from an input (P5-D5)', () => {
    setup();
    const input = screen.getByLabelText('Some field');
    input.focus();
    key({ key: 'Escape' }, input);
    expect(store!.getState().selection.selectedId).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole('region', { name: 'Canvas' }));
  });

  it('editing keys are ignored in editable elements (native editing wins)', () => {
    setup();
    editTitle();
    const input = screen.getByLabelText('Some field');
    expect(key({ key: 'Delete' }, input).defaultPrevented).toBe(false);
    key({ key: 'z', ctrlKey: true }, input);
    key({ key: 'Backspace' }, input);
    expect(section()).toEqual(['h1', 't1']);
    expect(store!.getState().history.present.page.title).toBe('Changed');
  });

  it('ignores IME composition', () => {
    setup();
    key({ key: 'Delete', isComposing: true });
    key({ key: 'Process', keyCode: 229 } as KeyboardEventInit);
    expect(section()).toEqual(['h1', 't1']);
  });

  it('ignores keys inside AntD popups, including Esc', () => {
    setup();
    const option = screen.getByText('popup option');
    key({ key: 'Delete' }, option);
    key({ key: 'Escape' }, option);
    expect(section()).toEqual(['h1', 't1']);
    expect(store!.getState().selection.selectedId).toBe('h1');
  });

  it('while a confirmation dialog is open: no shortcuts; Esc only closes the dialog', async () => {
    setup();
    dialogResults = [];
    fireEvent.click(screen.getByRole('button', { name: 'open dialog' }));
    await flush();
    const dialog = screen.getByRole('dialog');
    key({ key: 'Delete' });
    key({ key: 'z', ctrlKey: true });
    key({ key: 'Escape' });
    expect(section()).toEqual(['h1', 't1']);
    expect(store!.getState().selection.selectedId).toBe('h1');
    // Esc in the dialog dismisses it (resolves "cancel") and keeps the selection.
    fireEvent.keyDown(dialog, { key: 'Escape' });
    await flush();
    expect(dialogResults).toEqual([false]);
    expect(store!.getState().selection.selectedId).toBe('h1');
  });
});
