import { act, fireEvent, screen, within } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDoc } from '@/core/model/__fixtures__/builders';
import { serializeEnvelope } from '@/core/persistence/envelope';
import { STORAGE_KEY } from '@/core/persistence/storage';
import type { EditorStore } from '@/state/editorStore';
import { EditorLayout } from '../editor/EditorLayout';
import { useEditorStore } from '../editor/EditorProvider';
import { renderEditor } from '../editor/testing/renderEditor';
import { EditorDndProvider } from './EditorDndProvider';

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

const setup = () =>
  renderEditor(
    <EditorDndProvider>
      <Probe />
      <EditorLayout />
    </EditorDndProvider>,
    { initial: { [STORAGE_KEY]: serializeEnvelope(doc, 'x') } },
  );

const state = () => store!.getState();
const children = (id: string) => {
  const node = state().history.present.nodes[id];
  return node?.type === 'section' ? node.children : [];
};
const handle = (name: string) => screen.getByRole('button', { name: `Drag ${name}` });
const live = () => screen.getByTestId('dnd-live-region');

/** dnd-kit attaches its keyboard listeners on the next tick. */
const key = (target: Element, code: string) =>
  act(() => {
    fireEvent.keyDown(target, { code, key: code === 'Space' ? ' ' : code });
    vi.advanceTimersByTime(1);
  });
const press = (code: string) => key(document.activeElement ?? document.body, code);

const pickUp = (name: string) => {
  const target = handle(name);
  act(() => target.focus());
  key(target, 'Space');
};

// These tests render the whole editor layout. The first one in a worker pays the cold AntD
// CSS-in-JS render (~1.3 s alone under coverage, more under parallel CPU load), which exceeded
// Vitest's 5 s default once in `npm run verify`. Assertions are unaffected; only the time budget.
vi.setConfig({ testTimeout: 15_000 });

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
  store = undefined;
});

describe('EditorDndProvider: keyboard drag (US-4, P6-D7)', () => {
  it('moves a leaf with Space, arrows and Space: one history entry, selected, handle focused', () => {
    setup();
    pickUp('Heading: Heading');
    expect(live()).toHaveTextContent('Heading: Heading, current position.');
    press('ArrowDown'); // s1 slot 2 (after the Text)
    expect(live()).toHaveTextContent('Heading: Heading, Section 1, position 2.');
    press('Space');
    expect(children('s1')).toEqual(['t1', 'h1']);
    expect(state().history.past).toHaveLength(1);
    expect(state().selection.selectedId).toBe('h1');
    expect(document.activeElement).toBe(handle('Heading: Heading'));
    expect(live()).toHaveTextContent('Heading: Heading moved to Section 1, position 2.');
  });

  it('reaches the empty Section by keyboard', () => {
    setup();
    pickUp('Text: Text');
    press('ArrowDown'); // s2:0
    press('Enter');
    expect(children('s2')).toEqual(['t1']);
  });

  it('Esc cancels: nothing changes, Undo stays disabled', () => {
    setup();
    pickUp('Heading: Heading');
    press('ArrowDown');
    press('Escape');
    expect(children('s1')).toEqual(['h1', 't1']);
    expect(state().history.past).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
    expect(live()).toHaveTextContent('Move cancelled. Heading: Heading stays where it was.');
  });

  it('Esc that cancels a drag does not also deselect (shortcuts ignore handled keys)', () => {
    setup();
    act(() => state().select('t1'));
    pickUp('Heading: Heading');
    press('Escape');
    expect(state().selection.selectedId).toBe('t1');
  });
});

describe('EditorDndProvider: drag lifecycle (P6-D4)', () => {
  it('disables every document-changing control while dragging and restores them after', () => {
    setup();
    act(() => state().select('t1'));
    const names = ['Duplicate', 'Delete', 'New page', 'Import JSON', 'Add Heading'];
    for (const name of names) expect(screen.getByRole('button', { name })).toBeEnabled();
    pickUp('Heading: Heading');

    for (const name of names) expect(screen.getByRole('button', { name })).toBeDisabled();
    const nodeToolbar = screen.getByRole('toolbar', { name: 'Text: Text actions' });
    for (const button of within(nodeToolbar).getAllByRole('button')) expect(button).toBeDisabled();
    const panelMoves = screen.getByRole('group', { name: 'Move Text' });
    for (const button of within(panelMoves).getAllByRole('button')) expect(button).toBeDisabled();
    expect(screen.getByRole('textbox', { name: /text/i })).toBeDisabled();
    // Read-only actions stay available.
    expect(screen.getByRole('button', { name: 'Export JSON' })).toBeEnabled();

    press('Escape');
    for (const name of names) expect(screen.getByRole('button', { name })).toBeEnabled();
    expect(screen.getByRole('textbox', { name: /text/i })).toBeEnabled();
  });

  it('editing shortcuts do nothing during a drag', () => {
    setup();
    act(() => state().select('t1'));
    pickUp('Heading: Heading');
    act(() => {
      fireEvent.keyDown(window, { key: 'Delete' });
      fireEvent.keyDown(window, { key: 'd', ctrlKey: true });
    });
    expect(Object.keys(state().history.present.nodes)).toHaveLength(4);
    press('Escape');
  });

  it('a file chosen for import during a drag is ignored', async () => {
    setup();
    pickUp('Heading: Heading');
    const input = screen.getByLabelText('Import JSON file');
    const file = new File([serializeEnvelope(buildDoc([{ id: 'x1' }]), 'y')], 'page.json', {
      type: 'application/json',
    });
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } });
      await vi.runAllTimersAsync();
    });
    press('Escape');
    expect(state().history.present.rootIds).toEqual(['s1', 's2']);
  });

  it('unmounting mid-drag cleans up without changing the document', () => {
    const { unmount } = setup();
    pickUp('Heading: Heading');
    const before = state().history.present;
    unmount();
    expect(state().history.present).toBe(before);
  });
});

describe('EditorDndProvider: library items (P6-D5)', () => {
  it('are not keyboard-draggable: Enter and click each add exactly one node', () => {
    setup();
    act(() => state().select('t1'));
    const add = screen.getByRole('button', { name: 'Add Heading' });
    act(() => {
      fireEvent.keyDown(add, { code: 'Enter', key: 'Enter' });
      vi.advanceTimersByTime(1);
    });
    expect(state().history.past).toHaveLength(0); // keydown alone starts nothing
    fireEvent.click(add);
    expect(children('s1')).toHaveLength(3);
    expect(state().history.past).toHaveLength(1);
  });

  it('the click after an Esc-cancelled pointer drag of a library item adds nothing', () => {
    setup();
    const add = screen.getByRole('button', { name: 'Add Heading' });
    act(() => {
      fireEvent.pointerDown(add, { isPrimary: true, button: 0, clientX: 10, clientY: 10 });
      fireEvent.pointerMove(document, { clientX: 40, clientY: 40 });
    });
    expect(add).toBeDisabled(); // the drag is active
    act(() => {
      fireEvent.keyDown(document, { code: 'Escape', key: 'Escape' });
      vi.advanceTimersByTime(100);
    });
    expect(add).toBeEnabled();
    fireEvent.click(add); // released over the same button
    expect(state().history.past).toHaveLength(0);
    // A genuine later click (new pointerdown) still adds.
    fireEvent.pointerDown(add, { isPrimary: true, button: 0 });
    fireEvent.click(add);
    expect(state().history.past).toHaveLength(1);
  });
});
