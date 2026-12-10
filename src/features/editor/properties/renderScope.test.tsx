import { act, fireEvent, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDoc } from '@/core/model/__fixtures__/builders';
import { updateNodeProps } from '@/core/model/operations';
import { serializeEnvelope } from '@/core/persistence/envelope';
import { STORAGE_KEY } from '@/core/persistence/storage';
import type { EditorStore } from '@/state/editorStore';
import { useEditorStore } from '../EditorProvider';
import { renderEditor } from '../testing/renderEditor';
import { PropertiesPanel } from './PropertiesPanel';
import type * as FieldEditorModule from './useFieldEditor';

/**
 * Render scope of the properties panel (P10 follow-up, NFR-1). Chromium's Event Timing showed
 * ~14 ms of synchronous processing per keystroke even on a 2-node page: every edit re-rendered
 * the whole panel (every field's Ant Design controls), because the panel and each field
 * subscribed to the whole document. Each field component calls `useFieldEditor` once per
 * render, so counting those calls per field key measures which fields re-rendered.
 */
const renders = new Map<string, number>();
vi.mock('./useFieldEditor', async (importOriginal) => {
  const actual = await importOriginal<typeof FieldEditorModule>();
  return {
    useFieldEditor: (...args: Parameters<typeof actual.useFieldEditor>) => {
      renders.set(args[1], (renders.get(args[1]) ?? 0) + 1);
      return actual.useFieldEditor(...args);
    },
  };
});

/** s1: [h1, t1] */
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
function Probe() {
  const current = useEditorStore();
  useEffect(() => {
    store = current;
  });
  return null;
}

const setup = (selected: string | null) => {
  renderEditor(
    <>
      <Probe />
      <PropertiesPanel />
    </>,
    { initial: { [STORAGE_KEY]: serializeEnvelope(doc, 'x') } },
  );
  act(() => store!.getState().select(selected));
  renders.clear();
};

const rendered = () =>
  [...renders.entries()]
    .filter(([, n]) => n > 0)
    .map(([key]) => key)
    .sort();

beforeEach(() => {
  vi.useFakeTimers();
  renders.clear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('a property edit re-renders only the fields whose value changed (P10, NFR-1)', () => {
  it('typing in Text re-renders only the Text field', () => {
    setup('h1');
    act(() => {
      fireEvent.change(screen.getByLabelText('Text'), { target: { value: 'Typed' } });
    });
    expect(store!.getState().history.present.nodes.h1?.props).toMatchObject({ text: 'Typed' });
    expect(rendered()).toEqual(['text']);
  });

  it('a padding edit re-renders only that side (and its spacing field), not other fields', () => {
    setup('h1');
    act(() => {
      fireEvent.change(screen.getByRole('spinbutton', { name: 'Padding top' }), {
        target: { value: '7' },
      });
    });
    expect(rendered()).toEqual(['style.padding', 'style.padding.top']);
  });

  it('undo and redo re-render only the field they change', () => {
    setup('h1');
    act(() => {
      store!.getState().applyEdit((d) => updateNodeProps(d, 'h1', { text: 'Edited' }));
    });
    renders.clear();
    act(() => store!.getState().undo());
    expect(rendered()).toEqual(['text']);
    expect(screen.getByLabelText('Text')).toHaveValue('Heading');
    renders.clear();
    act(() => store!.getState().redo());
    expect(rendered()).toEqual(['text']);
    expect(screen.getByLabelText('Text')).toHaveValue('Edited');
  });

  it('an edit to another node re-renders no field of the selected node', () => {
    setup('h1');
    act(() => {
      store!.getState().applyEdit((d) => updateNodeProps(d, 't1', { text: 'Elsewhere' }));
    });
    expect(rendered()).toEqual([]);
  });
});
