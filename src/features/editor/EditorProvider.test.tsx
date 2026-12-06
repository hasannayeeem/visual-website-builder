import { act, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDoc } from '@/core/model/__fixtures__/builders';
import { updatePageSettings } from '@/core/model/operations';
import { serializeEnvelope } from '@/core/persistence/envelope';
import { BACKUP_KEY_PREFIX, STORAGE_KEY } from '@/core/persistence/storage';
import { useController, useEditor, useEditorStore } from './EditorProvider';
import { renderEditor } from './testing/renderEditor';

const stored = buildDoc([{ id: 's1', children: [{ id: 't1', type: 'text' }] }]);
const VALID = serializeEnvelope(stored, '2026-01-01T00:00:00.000Z');

/** Exposes store and controller state for assertions (recorded per committed render). */
let latest: { store?: ReturnType<typeof useEditorStore>; hasController: boolean[] } = {
  hasController: [],
};
function Probe() {
  const store = useEditorStore();
  const controller = useController();
  const title = useEditor((s) => s.history.present.page.title);
  useEffect(() => {
    latest.store = store;
    latest.hasController.push(controller !== null);
  });
  return <p data-testid="title">{title}</p>;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.UTC(2026, 11, 7, 12, 0, 0));
  latest = { hasController: [] };
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

const edit = (title: string) =>
  act(() => {
    latest.store!.getState().applyEdit((d) => updatePageSettings(d, { title }));
  });

describe('EditorProvider persistence lifecycle (R1, StrictMode)', () => {
  it('loads a valid stored document after mount and never writes at startup', () => {
    const { writes } = renderEditor(<Probe />, { initial: { [STORAGE_KEY]: VALID } });
    expect(screen.getByTestId('title')).toHaveTextContent('Untitled page');
    expect(latest.store!.getState().history.present).toEqual(stored);
    expect(latest.store!.getState().persistence.status).toBe('saved');
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(writes).toEqual([]);
  });

  it('keeps exactly one storage-event and one pagehide listener after the StrictMode cycle', () => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const count = (spy: typeof add, type: string) =>
      spy.mock.calls.filter(([eventType]) => eventType === type).length;

    const { unmount } = renderEditor(<Probe />);
    for (const type of ['storage', 'pagehide']) {
      expect(count(add, type) - count(remove, type), `${type} listeners after mount`).toBe(1);
    }
    unmount();
    for (const type of ['storage', 'pagehide']) {
      expect(count(add, type) - count(remove, type), `${type} listeners after unmount`).toBe(0);
    }
  });

  it('autosaves one edit exactly once (no duplicate controller subscription)', () => {
    const { writes } = renderEditor(<Probe />);
    edit('Mine');
    act(() => {
      vi.advanceTimersByTime(800);
    });
    expect(writes).toEqual([STORAGE_KEY]);
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(writes).toEqual([STORAGE_KEY]);
  });

  it('unmounting cancels a pending autosave without writing', () => {
    const { writes, unmount } = renderEditor(<Probe />);
    edit('Pending');
    // A save is pending. (Timer counts are not used here: AntD schedules its own timers.)
    expect(latest.store!.getState().persistence.status).toBe('dirty');
    unmount();
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(writes).toEqual([]);
  });

  it('flushes a pending autosave when the page is hidden', () => {
    const { writes } = renderEditor(<Probe />);
    edit('Leaving');
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(writes).toEqual([STORAGE_KEY]);
  });

  it('routes cross-tab storage events to the controller (autosave pauses)', () => {
    renderEditor(<Probe />);
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }));
    });
    expect(latest.store!.getState().persistence.externalChange).toBe(true);
  });

  it('invalid stored data under StrictMode creates exactly one backup', () => {
    const { storage } = renderEditor(<Probe />, { initial: { [STORAGE_KEY]: '{broken' } });
    const backups = [...storage.entries.keys()].filter((key) => key.startsWith(BACKUP_KEY_PREFIX));
    expect(backups).toHaveLength(1);
    expect(storage.entries.get(STORAGE_KEY)).toBe('{broken');
    expect(latest.store!.getState().persistence.notice).toMatchObject({ kind: 'recovered' });
  });

  it('exposes no controller before the effect has run and the live one afterwards', () => {
    renderEditor(<Probe />, { strict: false });
    expect(latest.hasController[0]).toBe(false);
    expect(latest.hasController.at(-1)).toBe(true);
  });
});
