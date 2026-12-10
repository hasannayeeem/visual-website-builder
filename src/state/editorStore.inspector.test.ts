import { describe, expect, it } from 'vitest';
import { buildDoc, sequentialIds } from '@/core/model/__fixtures__/builders';
import { updateNodeProps } from '@/core/model/operations';
import type { Issue } from '@/core/inspector/types';
import { createEditorStore } from './editorStore';

/** Inspector slice (SPEC §5.1, P9-D4): never part of undo/redo history (SPEC §6.2). */

const setup = () =>
  createEditorStore({
    ids: sequentialIds('n'),
    clock: { now: () => 0 },
    assertInvariants: true,
    initialDocument: buildDoc([{ id: 's', children: [{ id: 't', type: 'text' }] }]),
  });

const ISSUE: Issue = {
  id: 'design/empty-section:s',
  ruleId: 'design/empty-section',
  category: 'design',
  severity: 'info',
  message: 'Section is empty',
  nodeId: 's',
  source: 'rule-based',
};

/** A store with a selection, past entries and an active coalescing window. */
function withHistory() {
  const store = setup();
  store.getState().applyEdit((doc) => updateNodeProps(doc, 't', { text: 'a' }));
  store.getState().applyEdit((doc) => updateNodeProps(doc, 't', { text: 'b' }));
  store.getState().undo();
  // Selecting breaks coalescing (SPEC §6.2), so it happens before the coalesced edit.
  store.getState().select('t');
  store.getState().applyEdit((doc) => updateNodeProps(doc, 't', { text: 'c' }), {
    coalesceKey: 't:text',
  });
  return store;
}

describe('inspector slice', () => {
  it('starts empty, idle, not failed and not tied to a document', () => {
    expect(setup().getState().inspector).toEqual({
      issues: [],
      running: false,
      forDocument: null,
      failed: false,
    });
  });

  it('applyInspectorResult applies results for the current document and ends the run', () => {
    const store = setup();
    store.getState().setInspectorRunning(true);
    const present = store.getState().history.present;
    store.getState().applyInspectorResult([ISSUE], present);
    expect(store.getState().inspector).toEqual({
      issues: [ISSUE],
      running: false,
      forDocument: present,
      failed: false,
    });
  });

  it('ignores results for any other document (stale-result guard, SPEC §12.2)', () => {
    const store = setup();
    const old = store.getState().history.present;
    store.getState().applyEdit((doc) => updateNodeProps(doc, 't', { text: 'new' }));
    store.getState().setInspectorRunning(true);
    const before = store.getState().inspector;
    store.getState().applyInspectorResult([ISSUE], old);
    // Unchanged, including `running`: the run for the new document is still pending.
    expect(store.getState().inspector).toBe(before);
  });

  it('inspectionFailed ends the run, keeps the previous issues and marks the result not current', () => {
    const store = setup();
    const present = store.getState().history.present;
    store.getState().applyInspectorResult([ISSUE], present);
    store.getState().setInspectorRunning(true);
    store.getState().inspectionFailed();
    expect(store.getState().inspector).toEqual({
      issues: [ISSUE],
      running: false,
      forDocument: present,
      failed: true,
    });
    // A later successful run clears the failure.
    store.getState().setInspectorRunning(true);
    store.getState().applyInspectorResult([], present);
    expect(store.getState().inspector.failed).toBe(false);
  });

  it('setInspectorRunning only updates when the value changes', () => {
    const store = setup();
    const before = store.getState().inspector;
    store.getState().setInspectorRunning(false);
    expect(store.getState().inspector).toBe(before);
  });

  describe('never touches history, coalescing, selection, the document or other slices (SPEC §6.2)', () => {
    const actions = {
      setInspectorRunning: (s: ReturnType<typeof setup>) => s.getState().setInspectorRunning(true),
      applyInspectorResult: (s: ReturnType<typeof setup>) =>
        s.getState().applyInspectorResult([ISSUE], s.getState().history.present),
      'applyInspectorResult (stale)': (s: ReturnType<typeof setup>) =>
        s.getState().applyInspectorResult([ISSUE], buildDoc([])),
      inspectionFailed: (s: ReturnType<typeof setup>) => s.getState().inspectionFailed(),
    };

    for (const [name, act] of Object.entries(actions)) {
      it(name, () => {
        const store = withHistory();
        const { history, selection, ui, persistence } = store.getState();
        expect(history.past.length).toBeGreaterThan(0);
        expect(history.coalesce).not.toBeNull();
        act(store);
        const after = store.getState();
        expect(after.history).toBe(history);
        expect(after.history.past).toBe(history.past);
        expect(after.history.future).toBe(history.future);
        expect(after.history.present).toBe(history.present);
        expect(after.history.coalesce).toBe(history.coalesce);
        expect(after.selection).toBe(selection);
        expect(after.ui).toBe(ui);
        expect(after.persistence).toBe(persistence);
      });
    }
  });

  it('replace actions keep the slice; the controller re-runs on the new document', () => {
    const store = setup();
    store.getState().applyInspectorResult([ISSUE], store.getState().history.present);
    store.getState().resetDocument();
    expect(store.getState().inspector.issues).toEqual([ISSUE]);
    expect(store.getState().inspector.forDocument).not.toBe(store.getState().history.present);
  });
});
