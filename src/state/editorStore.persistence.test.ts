import { describe, expect, it, vi } from 'vitest';
import { buildDoc, deepFreeze, sequentialIds } from '@/core/model/__fixtures__/builders';
import { updateNodeProps } from '@/core/model/operations';
import { createEditorStore, type PersistenceState } from './editorStore';

const setup = () => {
  const store = createEditorStore({
    ids: sequentialIds('n'),
    clock: { now: () => 0 },
    assertInvariants: true,
    initialDocument: deepFreeze(buildDoc([{ id: 's1', children: [{ id: 't1', type: 'text' }] }])),
  });
  // Give the store some history and a selection so identity checks are meaningful.
  store.getState().applyEdit((d) => updateNodeProps(d, 't1', { text: 'edited' }));
  store.getState().select('t1');
  return store;
};

describe('persistence slice (SPEC §5.1; P3-D1, P4-D3)', () => {
  it('starts idle with no error, notice or external change', () => {
    expect(setup().getState().persistence).toEqual({
      status: 'idle',
      error: null,
      externalChange: false,
      notice: null,
    });
  });

  it.each<[string, Partial<PersistenceState>]>([
    ['status', { status: 'saving' }],
    ['error', { error: { kind: 'quotaExceeded', message: 'full' } }],
    ['notice', { notice: { kind: 'storageUnavailable' } }],
    ['externalChange', { externalChange: true }],
    [
      'several fields',
      { status: 'disabled', notice: { kind: 'unsupportedVersion', version: 2, supported: 1 } },
    ],
  ])('updating %s never touches history, selection, document or UI', (_label, patch) => {
    const store = setup();
    const before = store.getState();
    store.getState().setPersistence(patch);
    const after = store.getState();
    expect(after.persistence).toEqual({ ...before.persistence, ...patch });
    expect(after.history).toBe(before.history);
    expect(after.selection).toBe(before.selection);
    expect(after.ui).toBe(before.ui);
  });

  it('does not update state or notify subscribers when nothing changes', () => {
    const store = setup();
    store.getState().setPersistence({ status: 'saved' });
    const before = store.getState();
    const listener = vi.fn();
    store.subscribe(listener);
    store.getState().setPersistence({ status: 'saved' });
    store.getState().setPersistence({});
    expect(listener).not.toHaveBeenCalled();
    expect(store.getState()).toBe(before);
  });

  it('replace actions leave the persistence slice to the persistence controller', () => {
    const store = setup();
    store.getState().setPersistence({ status: 'saved' });
    const persistence = store.getState().persistence;
    store.getState().resetDocument();
    expect(store.getState().persistence).toBe(persistence);
  });
});
