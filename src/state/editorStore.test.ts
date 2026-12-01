import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COALESCE_WINDOW_MS, HISTORY_LIMIT } from '@/core/history/history';
import type { IdGenerator } from '@/core/ids';
import { buildDoc, deepFreeze, sequentialIds } from '@/core/model/__fixtures__/builders';
import {
  addNode,
  duplicateNode,
  moveNode,
  removeNode,
  updateNodeProps,
  updatePageSettings,
  type Created,
} from '@/core/model/operations';
import type { PageDocument } from '@/core/model/schema';
import { createEditorStore, type EditOperation, type EditorStoreOptions } from './editorStore';

/** s1: [h1, t1], s2: [b1], s3: [] */
const initial = (): PageDocument =>
  deepFreeze(
    buildDoc([
      {
        id: 's1',
        children: [
          { id: 'h1', type: 'heading' },
          { id: 't1', type: 'text' },
        ],
      },
      { id: 's2', children: [{ id: 'b1', type: 'button' }] },
      { id: 's3' },
    ]),
  );

const clock = { now: () => Date.now() };

const setup = (overrides: Partial<EditorStoreOptions> = {}) =>
  createEditorStore({
    ids: sequentialIds('n'),
    clock,
    assertInvariants: true,
    initialDocument: initial(),
    ...overrides,
  });

const typeText = (id: string, text: string) => (doc: PageDocument) =>
  updateNodeProps(doc, id, { text });

const textOf = (doc: PageDocument, id: string): unknown =>
  (doc.nodes[id]?.props as { text?: string } | undefined)?.text;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('initial state', () => {
  it('starts with the initial document, empty history, no selection and default UI', () => {
    const doc = initial();
    const state = setup({ initialDocument: doc }).getState();
    expect(state.history).toEqual({ past: [], present: doc, future: [], coalesce: null });
    expect(state.history.present).toBe(doc);
    expect(state.selection).toEqual({ selectedId: null });
    expect(state.ui).toEqual({ breakpoint: 'desktop', mode: 'edit', inspectorOpen: false });
  });

  it('asserts invariants on the initial document when enabled', () => {
    const broken = { ...initial(), rootIds: ['ghost'] };
    expect(() => setup({ initialDocument: broken })).toThrow(/invariant/i);
    expect(() => setup({ initialDocument: broken, assertInvariants: false })).not.toThrow();
  });
});

describe('SPEC §6.2 — history semantics, one row at a time', () => {
  describe('row: user document edits are recorded, one entry each', () => {
    it.each([
      [
        'add',
        (d: PageDocument, ids: IdGenerator) =>
          addNode(d, 'text', { parentId: 's3', index: 0 }, ids),
      ],
      ['delete', (d: PageDocument) => removeNode(d, 't1')],
      ['duplicate', (d: PageDocument, ids: IdGenerator) => duplicateNode(d, 'h1', ids)],
      ['move / reorder', (d: PageDocument) => moveNode(d, 'b1', { parentId: 's1', index: 0 })],
      ['property change', (d: PageDocument) => updateNodeProps(d, 'h1', { level: 1 })],
      ['page-settings change', (d: PageDocument) => updatePageSettings(d, { title: 'Home' })],
    ] satisfies ReadonlyArray<readonly [string, EditOperation<PageDocument | Created>]>)(
      '%s',
      (_label, op: EditOperation<PageDocument | Created>) => {
        const store = setup();
        const before = store.getState().history.present;
        const result = store.getState().applyEdit(op);
        expect(result.ok).toBe(true);
        const { history } = store.getState();
        expect(history.past).toEqual([before]);
        expect(history.past[0]).toBe(before);
        expect(history.present).not.toBe(before);
      },
    );
  });

  describe('row: continuous edits are coalesced within a 500 ms sliding window', () => {
    it('merges a typing burst into one undo step', () => {
      const store = setup();
      const before = store.getState().history.present;
      for (const text of ['H', 'He', 'Hel', 'Hell', 'Hello']) {
        store.getState().applyEdit(typeText('h1', text), { coalesceKey: 'h1:text' });
        vi.advanceTimersByTime(100);
      }
      expect(store.getState().history.past).toHaveLength(1);
      store.getState().undo();
      expect(store.getState().history.present).toBe(before);
    });

    it(`merges at exactly ${COALESCE_WINDOW_MS} ms and records a new entry at ${COALESCE_WINDOW_MS + 1} ms (fake timers)`, () => {
      const store = setup();
      store.getState().applyEdit(typeText('h1', 'a'), { coalesceKey: 'h1:text' });
      vi.advanceTimersByTime(COALESCE_WINDOW_MS);
      store.getState().applyEdit(typeText('h1', 'ab'), { coalesceKey: 'h1:text' });
      expect(store.getState().history.past).toHaveLength(1);

      vi.advanceTimersByTime(COALESCE_WINDOW_MS + 1);
      store.getState().applyEdit(typeText('h1', 'abc'), { coalesceKey: 'h1:text' });
      expect(store.getState().history.past).toHaveLength(2);
    });

    it('slides: each merged edit restarts the window', () => {
      const store = setup();
      for (const text of ['a', 'ab', 'abc', 'abcd']) {
        store.getState().applyEdit(typeText('h1', text), { coalesceKey: 'h1:text' });
        vi.advanceTimersByTime(COALESCE_WINDOW_MS);
      }
      expect(store.getState().history.past).toHaveLength(1);
    });

    it('rapid typing across two fields gives two entries (SPEC E17)', () => {
      const store = setup();
      store.getState().applyEdit(typeText('h1', 'a'), { coalesceKey: 'h1:text' });
      store.getState().applyEdit(typeText('t1', 'b'), { coalesceKey: 't1:text' });
      store.getState().applyEdit(typeText('t1', 'bc'), { coalesceKey: 't1:text' });
      expect(store.getState().history.past).toHaveLength(2);
    });
  });

  describe('row: coalescing breaks', () => {
    const startBurst = () => {
      const store = setup();
      store.getState().applyEdit(typeText('h1', 'a'), { coalesceKey: 'h1:text' });
      return store;
    };
    const continueBurst = (store: ReturnType<typeof setup>) =>
      store.getState().applyEdit(typeText('h1', 'ab'), { coalesceKey: 'h1:text' });

    it('field blur / drag start (breakCoalescing)', () => {
      const store = startBurst();
      store.getState().breakCoalescing();
      continueBurst(store);
      expect(store.getState().history.past).toHaveLength(2);
    });

    it('selection change', () => {
      const store = startBurst();
      store.getState().select('t1');
      store.getState().select('h1');
      continueBurst(store);
      expect(store.getState().history.past).toHaveLength(2);
    });

    it('any structural operation', () => {
      const store = startBurst();
      store.getState().applyEdit((d) => moveNode(d, 'b1', { parentId: 's3', index: 0 }));
      continueBurst(store);
      expect(store.getState().history.past).toHaveLength(3);
    });

    it('undo / redo', () => {
      const store = startBurst();
      store.getState().undo();
      store.getState().redo();
      continueBurst(store);
      expect(store.getState().history.past).toHaveLength(2);
    });
  });

  it('row: drag and drop — one completed drop is one entry', () => {
    const store = setup();
    store.getState().applyEdit((d) => moveNode(d, 't1', { parentId: 's2', index: 1 }));
    expect(store.getState().history.past).toHaveLength(1);
  });

  describe('row: selection changes are not recorded', () => {
    it('select / deselect never touch history', () => {
      const store = setup();
      const history = store.getState().history;
      store.getState().select('h1');
      store.getState().select(null);
      expect(store.getState().history).toBe(history);
    });

    it('after undo/redo the selection is kept if the node exists', () => {
      const store = setup();
      store.getState().applyEdit((d) => updateNodeProps(d, 'h1', { level: 3 }));
      store.getState().select('h1');
      store.getState().undo();
      expect(store.getState().selection.selectedId).toBe('h1');
      store.getState().redo();
      expect(store.getState().selection.selectedId).toBe('h1');
    });

    it('after undo/redo the selection is repaired if the node is gone', () => {
      const store = setup();
      store.getState().applyEdit((d, ids) => addNode(d, 'text', { parentId: 's1', index: 2 }, ids));
      expect(store.getState().selection.selectedId).toBe('n-1');
      store.getState().undo(); // n-1 disappears; previous sibling t1
      expect(store.getState().selection.selectedId).toBe('t1');
    });
  });

  it('row: UI state (breakpoint, preview mode, panels) is not recorded', () => {
    const store = setup();
    const history = store.getState().history;
    store.getState().setBreakpoint('mobile');
    store.getState().setMode('preview');
    store.getState().toggleInspector();
    expect(store.getState().ui).toEqual({
      breakpoint: 'mobile',
      mode: 'preview',
      inspectorOpen: true,
    });
    expect(store.getState().history).toBe(history);
  });

  describe('rows: replace actions (startup load, JSON import, reset) clear history', () => {
    const withHistory = () => {
      const store = setup();
      store.getState().applyEdit((d) => updateNodeProps(d, 'h1', { level: 1 }));
      store.getState().applyEdit((d) => updateNodeProps(d, 'h1', { level: 2 }));
      store.getState().undo();
      store.getState().applyEdit(typeText('h1', 'x'), { coalesceKey: 'h1:text' });
      store.getState().select('h1');
      return store;
    };

    it.each(['loadDocument', 'importDocument'] as const)('%s', (action) => {
      const store = withHistory();
      const replacement = deepFreeze(buildDoc([{ id: 'r1' }]));
      store.getState()[action](replacement);
      expect(store.getState().history).toEqual({
        past: [],
        present: replacement,
        future: [],
        coalesce: null,
      });
      expect(store.getState().history.present).toBe(replacement);
      expect(store.getState().selection.selectedId).toBeNull();
    });

    it('resetDocument creates a blank document (one empty section) with fresh IDs', () => {
      const store = withHistory();
      store.getState().resetDocument();
      const { history } = store.getState();
      expect(history.past).toEqual([]);
      expect(history.future).toEqual([]);
      expect(history.coalesce).toBeNull();
      expect(history.present.rootIds).toEqual(['n-1']);
      expect(history.present.nodes['n-1']).toMatchObject({ type: 'section', children: [] });
      expect(store.getState().selection.selectedId).toBeNull();
    });

    it('asserts invariants on replacement documents when enabled, leaving state unchanged', () => {
      const store = withHistory();
      const before = store.getState();
      expect(() => store.getState().importDocument({ ...initial(), rootIds: ['ghost'] })).toThrow(
        /invariant/i,
      );
      expect(store.getState()).toBe(before);
    });
  });

  it('row: self-cancelling coalesced burst removes only its own entry (P3-D3)', () => {
    const store = setup();
    store.getState().applyEdit((d) => updateNodeProps(d, 't1', { text: 'unrelated' }));
    const afterUnrelated = store.getState().history.present;
    store.getState().applyEdit(typeText('h1', 'Headingx'), { coalesceKey: 'h1:text' });
    store.getState().applyEdit(typeText('h1', 'Heading'), { coalesceKey: 'h1:text' });
    const { history } = store.getState();
    expect(history.past).toHaveLength(1);
    expect(history.present).toBe(afterUnrelated);
    expect(history.coalesce).toBeNull();
  });

  describe('row: failed, no-op and throwing edits change nothing (P3-D2)', () => {
    const expectUntouched = (store: ReturnType<typeof setup>, act: () => void) => {
      const before = store.getState();
      const listener = vi.fn();
      const unsubscribe = store.subscribe(listener);
      act();
      unsubscribe();
      expect(store.getState()).toBe(before);
      expect(listener).not.toHaveBeenCalled();
    };

    it('a failed Result is returned and nothing changes', () => {
      const store = setup();
      store.getState().select('h1'); // before the burst: selecting breaks coalescing (§6.2)
      store.getState().applyEdit(typeText('h1', 'a'), { coalesceKey: 'h1:text' });
      expectUntouched(store, () => {
        const result = store
          .getState()
          .applyEdit((d) => updateNodeProps(d, 'h1', { style: { color: 'red' } }));
        expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_PROPS' } });
      });
      // the failed edit also did not break the burst
      store.getState().applyEdit(typeText('h1', 'ab'), { coalesceKey: 'h1:text' });
      expect(store.getState().history.past).toHaveLength(1);
    });

    it('invalid placement is returned and nothing changes', () => {
      const store = setup();
      expectUntouched(store, () => {
        const result = store
          .getState()
          .applyEdit((d, ids) => addNode(d, 'text', { parentId: null, index: 0 }, ids));
        expect(result).toMatchObject({ ok: false, error: { code: 'INVALID_PLACEMENT' } });
      });
    });

    it('a no-op edit creates no entry and no state update', () => {
      const store = setup();
      expectUntouched(store, () => {
        const result = store
          .getState()
          .applyEdit((d) => updateNodeProps(d, 'h1', { text: 'Heading' }));
        expect(result.ok).toBe(true);
      });
    });

    it('a broken ID generator is rethrown and nothing changes', () => {
      const store = setup({ ids: { next: () => 't1' } });
      store.getState().select('h1');
      expectUntouched(store, () => {
        expect(() =>
          store
            .getState()
            .applyEdit((d, ids) => addNode(d, 'text', { parentId: 's1', index: 0 }, ids)),
        ).toThrow(/duplicate ID/);
      });
    });

    it('a dev-only invariant violation is rethrown and nothing changes', () => {
      const store = setup();
      const corrupt = (d: PageDocument) => ({
        ok: true as const,
        value: { ...d, rootIds: [...d.rootIds, 'ghost'] },
      });
      expectUntouched(store, () => {
        expect(() => store.getState().applyEdit(corrupt)).toThrow(/invariant/i);
      });
    });

    it('with assertInvariants disabled the store does not check (production behavior)', () => {
      const store = setup({ assertInvariants: false });
      const corrupt = (d: PageDocument) => ({
        ok: true as const,
        value: { ...d, rootIds: [...d.rootIds, 'ghost'] },
      });
      expect(() => store.getState().applyEdit(corrupt)).not.toThrow();
    });
  });

  describe('row: history limit — 100 undo steps; a new edit clears redo', () => {
    it('the 101st edit drops the oldest entry (SPEC E18)', () => {
      const store = setup();
      const presents: PageDocument[] = [store.getState().history.present];
      for (let i = 1; i <= HISTORY_LIMIT + 1; i++) {
        store.getState().applyEdit(typeText('h1', `v${i}`));
        presents.push(store.getState().history.present);
      }
      expect(store.getState().history.past).toHaveLength(HISTORY_LIMIT);
      for (let i = 0; i < HISTORY_LIMIT; i++) store.getState().undo();
      // The initial document (presents[0]) was dropped; the oldest reachable is after edit 1.
      expect(store.getState().history.present).toBe(presents[1]);
      expect(textOf(store.getState().history.present, 'h1')).toBe('v1');
      const atBottom = store.getState();
      store.getState().undo();
      expect(store.getState()).toBe(atBottom);
    });

    it('a new edit after undo clears the redo stack', () => {
      const store = setup();
      store.getState().applyEdit(typeText('h1', 'a'));
      store.getState().applyEdit(typeText('h1', 'b'));
      store.getState().undo();
      expect(store.getState().history.future).toHaveLength(1);
      store.getState().applyEdit(typeText('h1', 'c'));
      expect(store.getState().history.future).toEqual([]);
      const before = store.getState();
      store.getState().redo();
      expect(store.getState()).toBe(before);
    });
  });
});

describe('selection', () => {
  it('selects the created node after add and duplicate (US-1, US-3)', () => {
    const store = setup();
    store.getState().applyEdit((d, ids) => addNode(d, 'image', { parentId: 's3', index: 0 }, ids));
    expect(store.getState().selection.selectedId).toBe('n-1');
    store.getState().applyEdit((d, ids) => duplicateNode(d, 's1', ids));
    const duplicated = store.getState().selection.selectedId;
    expect(store.getState().history.present.nodes[duplicated!]?.type).toBe('section');
  });

  it('selects the leaf (not the auto-created section) in an empty document (D4)', () => {
    const empty = deepFreeze({ ...initial(), rootIds: [], nodes: {} });
    const store = setup({ initialDocument: empty });
    store
      .getState()
      .applyEdit((d, ids) => addNode(d, 'heading', { parentId: null, index: 0 }, ids));
    const selected = store.getState().selection.selectedId;
    expect(store.getState().history.present.nodes[selected!]?.type).toBe('heading');
  });

  it('repairs the selection when the selected node is deleted (SPEC E1)', () => {
    const store = setup();
    store.getState().select('h1');
    store.getState().applyEdit((d) => removeNode(d, 'h1'));
    expect(store.getState().selection.selectedId).toBe('t1');
  });

  it('undo restores a deleted node at its original index (SPEC E2)', () => {
    const store = setup();
    const before = store.getState().history.present;
    store.getState().applyEdit((d) => removeNode(d, 'h1'));
    store.getState().undo();
    expect(store.getState().history.present).toBe(before);
    store.getState().redo();
    expect(store.getState().history.present.nodes.h1).toBeUndefined();
  });

  it('keeps the selection when an unrelated edit happens', () => {
    const store = setup();
    store.getState().select('b1');
    const selection = store.getState().selection;
    store.getState().applyEdit((d) => updateNodeProps(d, 'h1', { level: 4 }));
    expect(store.getState().selection).toBe(selection);
  });

  it('ignores selection of unknown IDs and repeated selection of the same node', () => {
    const store = setup();
    store.getState().select('h1');
    const before = store.getState();
    store.getState().select('ghost');
    store.getState().select('h1');
    expect(store.getState()).toBe(before);
  });
});

describe('UI actions', () => {
  it('do not update state when the value is unchanged', () => {
    const store = setup();
    const before = store.getState();
    store.getState().setBreakpoint('desktop');
    store.getState().setMode('edit');
    expect(store.getState()).toBe(before);
  });

  it('toggleInspector flips the panel state', () => {
    const store = setup();
    store.getState().toggleInspector();
    store.getState().toggleInspector();
    expect(store.getState().ui.inspectorOpen).toBe(false);
  });
});

describe('undo / redo / breakCoalescing without effect', () => {
  it('do not update state when there is nothing to do', () => {
    const store = setup();
    const before = store.getState();
    store.getState().undo();
    store.getState().redo();
    store.getState().breakCoalescing();
    expect(store.getState()).toBe(before);
  });
});
