import { act, fireEvent, screen, within } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDoc } from '@/core/model/__fixtures__/builders';
import { serializeEnvelope } from '@/core/persistence/envelope';
import { STORAGE_KEY } from '@/core/persistence/storage';
import type { EditorStore } from '@/state/editorStore';
import { useController, useEditorStore } from '../EditorProvider';
import { renderEditor } from '../testing/renderEditor';
import { PropertiesPanel } from './PropertiesPanel';

/** s1: [h1, t1, i1] */
const doc = buildDoc([
  {
    id: 's1',
    children: [
      { id: 'h1', type: 'heading' },
      { id: 't1', type: 'text' },
      { id: 'i1', type: 'image' },
    ],
  },
]);
const other = buildDoc([{ id: 'x1', children: [{ id: 'x2', type: 'text' }] }]);

let store: EditorStore | undefined;
let controller: ReturnType<typeof useController> = null;
function Probe() {
  const current = useEditorStore();
  const active = useController();
  useEffect(() => {
    store = current;
    controller = active;
  });
  return null;
}

const setup = (selected: string | null = null) => {
  const result = renderEditor(
    <>
      <Probe />
      <PropertiesPanel />
    </>,
    { initial: { [STORAGE_KEY]: serializeEnvelope(doc, 'x') } },
  );
  if (selected) act(() => store!.getState().select(selected));
  return result;
};

const present = () => store!.getState().history.present;
const props = (id: string) => present().nodes[id]?.props as Record<string, unknown>;
const style = (id: string) => props(id).style as Record<string, unknown>;
const type = (label: string, value: string) =>
  act(() => {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  });

/**
 * Current (non-leaving) form messages matching the text. AntD animates old messages out
 * and waits for CSS transitionend, which jsdom never fires, so a removed message stays in
 * the DOM with a "-leave" class (opacity 0, height 0).
 */
const currentMessages = (text: RegExp) =>
  screen.queryAllByText(text).filter((element) => !/-leave\b/.test(element.className));

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('PropertiesPanel', () => {
  it('shows page settings when nothing is selected', () => {
    setup();
    expect(screen.getByRole('heading', { name: 'Page settings' })).toBeInTheDocument();
    expect(screen.getByLabelText('Page title')).toHaveValue('Untitled page');
  });

  it('shows the selected node fields grouped as in SPEC §4.3', () => {
    setup('h1');
    expect(screen.getByRole('heading', { name: 'Heading properties' })).toBeInTheDocument();
    for (const group of ['Content', 'Typography', 'Color', 'Spacing', 'Alignment']) {
      expect(screen.getByRole('heading', { name: group })).toBeInTheDocument();
    }
    expect(screen.getByLabelText('Text')).toHaveValue('Heading');
  });

  it('a valid edit updates the store; a typing burst is one undo step (coalescing)', () => {
    setup('h1');
    for (const text of ['W', 'We', 'Wel', 'Welcome']) type('Text', text);
    expect(props('h1').text).toBe('Welcome');
    expect(store!.getState().history.past).toHaveLength(1);
  });

  it('blur ends the burst and never writes', () => {
    setup('h1');
    type('Text', 'A');
    const before = present();
    act(() => {
      fireEvent.blur(screen.getByLabelText('Text'));
    });
    expect(present()).toBe(before);
    expect(store!.getState().history.coalesce).toBeNull();
    type('Text', 'AB');
    expect(store!.getState().history.past).toHaveLength(2);
  });

  describe('invalid input keeps a local draft (R3)', () => {
    it('shows the error inline and leaves the store unchanged', () => {
      setup();
      const before = present();
      type('Language', 'english');
      expect(screen.getByLabelText('Language')).toHaveValue('english');
      expect(screen.getByText(/Invalid language tag/)).toBeInTheDocument();
      expect(present()).toBe(before);
    });

    it('an invalid keystroke inside a burst does not split it', () => {
      setup();
      type('Page title', 'A');
      type('Page title', 'x'.repeat(201));
      type('Page title', 'AB');
      expect(present().page.title).toBe('AB');
      expect(store!.getState().history.past).toHaveLength(1);
    });

    it('is discarded when the document changes elsewhere (valid edit, undo, redo)', () => {
      setup();
      type('Page title', 'Home');
      act(() => {
        fireEvent.blur(screen.getByLabelText('Page title'));
      });
      type('Language', 'english');
      act(() => store!.getState().undo());
      expect(screen.getByLabelText('Language')).toHaveValue('en');
      expect(currentMessages(/Invalid language tag/)).toEqual([]);

      type('Language', 'english');
      act(() => store!.getState().redo());
      expect(screen.getByLabelText('Language')).toHaveValue('en');
    });

    it('stays discarded when undo then redo restores the same document object', () => {
      // Regression (P5 final review): history snapshots are reused by reference, so a draft
      // tied to document X must not reappear when redo makes X `present` again.
      setup();
      type('Page title', 'Home');
      act(() => {
        fireEvent.blur(screen.getByLabelText('Page title'));
      });
      const base = present();
      type('Language', 'english');
      act(() => store!.getState().undo());
      act(() => store!.getState().redo());
      expect(present()).toBe(base);
      expect(screen.getByLabelText('Language')).toHaveValue('en');
      expect(currentMessages(/Invalid language tag/)).toEqual([]);
    });

    it('is discarded on reset, import and external replacement', () => {
      setup();
      type('Language', 'english');
      act(() => store!.getState().resetDocument());
      expect(screen.getByLabelText('Language')).toHaveValue('en');

      type('Language', 'english');
      act(() => {
        controller!.importText(serializeEnvelope(other, 'x'));
      });
      expect(screen.getByLabelText('Language')).toHaveValue('en');

      type('Language', 'english');
      act(() => store!.getState().loadDocument(doc));
      expect(screen.getByLabelText('Language')).toHaveValue('en');
    });

    it('is discarded when the selection changes', () => {
      setup('h1');
      type('Text', 'x'.repeat(501));
      expect(screen.getByText(/500/)).toBeInTheDocument();
      act(() => store!.getState().select('t1'));
      act(() => store!.getState().select('h1'));
      expect(screen.getByLabelText('Text')).toHaveValue('Heading');
    });
  });

  it('clears an optional field (patch with undefined)', () => {
    setup('t1');
    expect(style('t1').lineHeight).toBe(1.5);
    act(() => {
      fireEvent.change(screen.getByRole('spinbutton', { name: 'Line height' }), {
        target: { value: '' },
      });
    });
    expect(Object.hasOwn(style('t1'), 'lineHeight')).toBe(false);
  });

  it('edits a length with its unit', () => {
    setup('h1');
    act(() => {
      fireEvent.change(screen.getByRole('spinbutton', { name: 'Font size' }), {
        target: { value: '24' },
      });
    });
    expect(style('h1').fontSize).toEqual({ value: 24, unit: 'px' });
  });

  it('edits spacing per side', () => {
    setup('h1');
    act(() => {
      fireEvent.change(screen.getByRole('spinbutton', { name: 'Padding top' }), {
        target: { value: '8' },
      });
    });
    expect((style('h1').padding as Record<string, unknown>).top).toEqual({ value: 8, unit: 'px' });
  });

  it('toggles a boolean field', () => {
    setup('i1');
    act(() => {
      fireEvent.click(screen.getByRole('switch', { name: 'Decorative image' }));
    });
    expect(props('i1').decorative).toBe(true);
  });

  it('has move up/down buttons for the selected node (SPEC §8.5), disabled at the edges', () => {
    setup('h1'); // s1: [h1, t1, i1]
    const panel = screen.getByRole('group', { name: 'Move Heading' });
    expect(within(panel).getByRole('button', { name: 'Move Heading up' })).toBeDisabled();
    act(() => {
      fireEvent.click(within(panel).getByRole('button', { name: 'Move Heading down' }));
    });
    expect(present().nodes.s1).toMatchObject({ children: ['t1', 'h1', 'i1'] });
    expect(store!.getState().selection.selectedId).toBe('h1');
    expect(store!.getState().history.past).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Move Heading up' })).toBeEnabled();
  });

  it('warns about an unsafe URL using safeUrl, and still stores the value (SPEC §11.5)', () => {
    setup('i1');
    type('Image URL', 'javascript:alert(1)');
    expect(props('i1').src).toBe('javascript:alert(1)');
    const field = screen.getByLabelText('Image URL').closest('.ant-form-item')!;
    expect(
      within(field as HTMLElement).getByText(/won.t be shown or exported/),
    ).toBeInTheDocument();
    type('Image URL', 'https://example.com/a.png');
    expect(currentMessages(/won.t be shown or exported/)).toEqual([]);
  });
});
