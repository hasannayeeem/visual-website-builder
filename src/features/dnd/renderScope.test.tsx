import { act, fireEvent, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDoc } from '@/core/model/__fixtures__/builders';
import { updateNodeProps } from '@/core/model/operations';
import { serializeEnvelope } from '@/core/persistence/envelope';
import { STORAGE_KEY } from '@/core/persistence/storage';
import type { EditorStore } from '@/state/editorStore';
import { Canvas } from '../editor/canvas/Canvas';
import { useEditorStore } from '../editor/EditorProvider';
import { renderEditor, settleInspector } from '../editor/testing/renderEditor';
import type * as DragHandleModule from './DragHandle';
import { EditorDndProvider } from './EditorDndProvider';

/**
 * Render scope of an edit (P10, NFR-1/NFR-2 regression). The perf harness found that every edit
 * re-rendered all canvas node frames and every drag handle (an Ant Design Tooltip + Button with
 * a dnd-kit `useDraggable`), which made edits on a 200-node page miss the 50 ms target. Counting
 * drag-handle renders catches both causes: an unmemoized NodeFrame tree and a drag context or
 * DndContext that changes on ordinary edits.
 */
const renders = new Map<string, number>();
vi.mock('./DragHandle', async (importOriginal) => {
  const actual = await importOriginal<typeof DragHandleModule>();
  return {
    DragHandle: (props: Parameters<typeof actual.DragHandle>[0]) => {
      renders.set(props.id, (renders.get(props.id) ?? 0) + 1);
      return actual.DragHandle(props);
    },
  };
});

/** s1: [h1, t1, b1]; s2: [h2, t2]; s3: [] */
const doc = buildDoc([
  {
    id: 's1',
    children: [
      { id: 'h1', type: 'heading' },
      { id: 't1', type: 'text' },
      { id: 'b1', type: 'button' },
    ],
  },
  {
    id: 's2',
    children: [
      { id: 'h2', type: 'heading' },
      { id: 't2', type: 'text' },
    ],
  },
  { id: 's3' },
]);

let store: EditorStore | undefined;
function Probe() {
  const current = useEditorStore();
  useEffect(() => {
    store = current;
  });
  return null;
}

const setup = async () => {
  renderEditor(
    <EditorDndProvider>
      <Probe />
      <Canvas />
    </EditorDndProvider>,
    { initial: { [STORAGE_KEY]: serializeEnvelope(doc, 'x') } },
  );
  await settleInspector();
  renders.clear();
};

const rendered = () =>
  [...renders.entries()]
    .filter(([, n]) => n > 0)
    .map(([id]) => id)
    .sort();

beforeEach(() => {
  vi.useFakeTimers();
  renders.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('an edit re-renders only what it changed (P10 perf regression)', () => {
  it('a property edit re-renders only the edited node’s drag handle', async () => {
    await setup();
    act(() => {
      store!.getState().applyEdit((d) => updateNodeProps(d, 't2', { text: 'Changed' }));
    });
    expect(screen.getByText('Changed')).toBeInTheDocument();
    expect(rendered()).toEqual(['t2']);
  });

  it('undo and redo re-render only the affected node’s drag handle', async () => {
    await setup();
    act(() => {
      store!.getState().applyEdit((d) => updateNodeProps(d, 'h1', { text: 'Edited' }));
    });
    renders.clear();
    act(() => store!.getState().undo());
    expect(rendered()).toEqual(['h1']);
    renders.clear();
    act(() => store!.getState().redo());
    expect(rendered()).toEqual(['h1']);
  });

  it('the drop indicator still follows the document during a keyboard drag', async () => {
    await setup();
    const handle = document.querySelector<HTMLElement>('[data-drag-handle="t1"]');
    if (!handle) throw new Error('missing drag handle');
    act(() => {
      handle.focus();
      fireEvent.keyDown(handle, { code: 'Space', key: ' ' });
      vi.advanceTimersByTime(1); // dnd-kit attaches its keyboard listeners on the next tick
    });
    act(() => {
      fireEvent.keyDown(document.activeElement ?? document.body, {
        code: 'ArrowDown',
        key: 'ArrowDown',
      });
      vi.advanceTimersByTime(1);
    });
    expect(document.querySelectorAll('[data-drop-indicator]').length).toBeGreaterThan(0);
    act(() => {
      fireEvent.keyDown(document.activeElement ?? document.body, { code: 'Escape', key: 'Escape' });
      vi.advanceTimersByTime(1);
    });
    expect(document.querySelectorAll('[data-drop-indicator]')).toHaveLength(0);
  });
});
