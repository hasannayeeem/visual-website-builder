import { act, fireEvent, screen, within } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDoc } from '@/core/model/__fixtures__/builders';
import { serializeHtml } from '@/core/export/serializeHtml';
import { serializeEnvelope } from '@/core/persistence/envelope';
import { BACKUP_KEY_PREFIX, STORAGE_KEY } from '@/core/persistence/storage';
import type { EditorStore } from '@/state/editorStore';
import { useEditorStore } from '../editor/EditorProvider';
import { renderEditor, settleInspector } from '../editor/testing/renderEditor';
import { ImportExportButtons } from './ImportExportButtons';
import { PersistenceBanners } from './PersistenceBanners';

vi.mock('@/platform/download', () => ({ downloadTextFile: vi.fn() }));
const { downloadTextFile } = await import('@/platform/download');

const mine = buildDoc([{ id: 's1', children: [{ id: 'h1', type: 'heading' }] }]);
const other = buildDoc([{ id: 'x1', children: [{ id: 'x2', type: 'text' }] }]);
const VALID = serializeEnvelope(mine, '2026-01-01T00:00:00.000Z');
const OTHER = serializeEnvelope(other, '2026-01-02T00:00:00.000Z');
const FUTURE = VALID.replace('"schemaVersion": 1', '"schemaVersion": 9');

let store: EditorStore | undefined;
function Probe() {
  const current = useEditorStore();
  useEffect(() => {
    store = current;
  });
  return null;
}

const setup = (initial: Record<string, string>) =>
  renderEditor(
    <>
      <Probe />
      <PersistenceBanners />
      <ImportExportButtons />
    </>,
    { initial },
  );

/** Fake timers are active: advance them so AntD dialogs open and close. */
const flush = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(200);
  });
const click = async (name: string | RegExp) => {
  fireEvent.click(screen.getByRole('button', { name }));
  await flush();
};
/** Opens the "Export" menu and chooses a format (P8: JSON and HTML share one menu). */
const exportAs = async (name: 'Export JSON' | 'Export HTML') => {
  await click('Export');
  fireEvent.click(screen.getByRole('menuitem', { name }));
  await flush();
};
/**
 * Clicks a button in the newest dialog. In jsdom a cancelled dialog stays in the DOM in its
 * leave animation (CSS transitionend never fires), so earlier dialogs may still be present.
 */
const clickInLatestDialog = async (name: string) => {
  const dialogs = screen.getAllByRole('dialog');
  fireEvent.click(within(dialogs[dialogs.length - 1]!).getByRole('button', { name }));
  await flush();
};
const persistence = () => store!.getState().persistence;

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(downloadTextFile).mockClear();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('recovery notices (SPEC §9.4, P4-D3)', () => {
  it('recovered: offers the backup download and can be dismissed', async () => {
    setup({ [STORAGE_KEY]: '{broken' });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('could not be loaded');
    await click('Download backup');
    expect(downloadTextFile).toHaveBeenCalledWith(
      expect.stringMatching(/^aiwb-stored-data-\d{8}-\d{4}\.txt$/),
      '{broken',
      'text/plain',
    );
    await click('Dismiss');
    expect(persistence().notice).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('recovered: lists backups and deletes one only after confirmation (P4-D6)', async () => {
    const { storage } = setup({ [STORAGE_KEY]: '{broken' });
    const backup = [...storage.entries.keys()].find((key) => key.startsWith(BACKUP_KEY_PREFIX))!;
    await click('Manage backups');
    const list = screen.getByRole('list', { name: 'Backups' });
    expect(within(list).getAllByRole('listitem')).toHaveLength(1);
    expect(within(list).getByRole('button', { name: 'Download' })).toBeInTheDocument();
    await click(/Delete backup/);
    await click('Cancel');
    expect(storage.entries.has(backup)).toBe(true);
    await click(/Delete backup/);
    await clickInLatestDialog('Delete');
    expect(storage.entries.has(backup)).toBe(false);
    expect(screen.queryByRole('list', { name: 'Backups' })).toBeNull();
    expect(screen.getByText('No backups')).toBeInTheDocument();
  });

  it('a download of missing stored data reports an error instead of throwing', async () => {
    const { storage } = setup({ [STORAGE_KEY]: FUTURE });
    storage.entries.delete(STORAGE_KEY);
    await click('Download stored data');
    expect(downloadTextFile).not.toHaveBeenCalled();
    expect(screen.getByText(/No stored data was found/)).toBeInTheDocument();
  });

  describe('unsupported version: discard only with consent (P4-D5, R6)', () => {
    it('cancel changes nothing', async () => {
      const { storage } = setup({ [STORAGE_KEY]: FUTURE });
      await settleInspector();
      const before = store!.getState();
      await click('Discard stored data and start fresh');
      await click('Cancel');
      expect(store!.getState()).toBe(before);
      expect(storage.entries.get(STORAGE_KEY)).toBe(FUTURE);
      expect(storage.log).toEqual([]);
    });

    it('OK removes the stored data, clears the notice and re-enables autosave', async () => {
      const { storage } = setup({ [STORAGE_KEY]: FUTURE });
      await click('Discard stored data and start fresh');
      await click('Discard and start fresh');
      expect(storage.log).toContainEqual({ op: 'remove', key: STORAGE_KEY });
      expect(persistence().notice).toBeNull();
      expect(persistence().status).toBe('dirty');
    });

    it('OK after the notice changed while the dialog was open does nothing', async () => {
      const { storage } = setup({ [STORAGE_KEY]: FUTURE });
      await click('Discard stored data and start fresh');
      act(() => store!.getState().setPersistence({ notice: { kind: 'storageUnavailable' } }));
      await click('Discard and start fresh');
      expect(storage.entries.get(STORAGE_KEY)).toBe(FUTURE);
      expect(screen.getByText(/changed while the dialog was open/)).toBeInTheDocument();
    });
  });

  it('backup failed: autosave off; "Reset storage" removes the data only after confirmation', async () => {
    const { storage } = renderEditor(
      <>
        <Probe />
        <PersistenceBanners />
      </>,
      {
        initial: { [STORAGE_KEY]: '{broken' },
        configure: (s) => {
          s.fail.write = 'quotaExceeded'; // the backup cannot be written at startup
        },
      },
    );
    expect(persistence()).toMatchObject({ status: 'disabled', notice: { kind: 'backupFailed' } });
    expect(screen.getByRole('alert')).toHaveTextContent('could not be loaded or backed up');
    await click('Reset storage');
    await click('Cancel');
    expect(storage.entries.get(STORAGE_KEY)).toBe('{broken');
    storage.fail.write = undefined;
    await click('Reset storage');
    await clickInLatestDialog('Delete stored data');
    expect(storage.entries.has(STORAGE_KEY)).toBe(false);
    expect(persistence().notice).toBeNull();
  });
});

describe('external change (SPEC §9.6, R6)', () => {
  const externalChange = () =>
    act(() => {
      window.dispatchEvent(new StorageEvent('storage', { key: STORAGE_KEY }));
    });

  it('"Load newer version" replaces the document after confirmation and clears history', async () => {
    const { storage } = setup({ [STORAGE_KEY]: VALID });
    externalChange();
    storage.entries.set(STORAGE_KEY, OTHER);
    await click('Load newer version');
    await click('Replace my page');
    expect(store!.getState().history.present).toEqual(other);
    expect(persistence().externalChange).toBe(false);
  });

  it('"Keep mine" resumes autosave and removes the banner', async () => {
    setup({ [STORAGE_KEY]: VALID });
    externalChange();
    await click('Keep mine');
    expect(persistence().externalChange).toBe(false);
    expect(screen.queryByText(/changed in another tab/)).toBeNull();
  });

  it('"Load newer version" does nothing if the conflict was resolved while the dialog was open', async () => {
    const { storage } = setup({ [STORAGE_KEY]: VALID });
    externalChange();
    storage.entries.set(STORAGE_KEY, OTHER);
    await click('Load newer version');
    act(() => store!.getState().setPersistence({ externalChange: false }));
    const before = store!.getState().history;
    fireEvent.click(
      within(screen.getByRole('dialog')).getByRole('button', { name: 'Replace my page' }),
    );
    await flush();
    expect(store!.getState().history).toBe(before);
  });
});

describe('JSON import and export (SPEC §9.7, P5-D2, R6)', () => {
  const choose = async (content: string) => {
    const input = screen.getByLabelText('Import JSON file');
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File([content], 'page.json')] } });
      await vi.advanceTimersByTimeAsync(0);
    });
    await flush();
  };

  it('exports the current page as a JSON download', async () => {
    setup({ [STORAGE_KEY]: VALID });
    await exportAs('Export JSON');
    expect(downloadTextFile).toHaveBeenCalledWith(
      expect.stringMatching(/^untitled-page-\d{8}-\d{4}\.json$/),
      expect.stringContaining('"schemaVersion": 1'),
      'application/json',
    );
  });

  it('exports the current page as a standalone HTML download, without editing or saving (P8-D8)', async () => {
    const { storage } = setup({ [STORAGE_KEY]: VALID });
    const before = store!.getState();
    const stored = storage.entries.get(STORAGE_KEY);
    await exportAs('Export HTML');
    expect(downloadTextFile).toHaveBeenCalledTimes(1);
    expect(downloadTextFile).toHaveBeenCalledWith(
      expect.stringMatching(/^untitled-page-\d{8}-\d{4}\.html$/),
      serializeHtml(before.history.present),
      'text/html;charset=utf-8',
    );
    // No history entry, no document change and no autosave.
    expect(store!.getState().history).toBe(before.history);
    expect(store!.getState().persistence.status).toBe(before.persistence.status);
    expect(storage.entries.get(STORAGE_KEY)).toBe(stored);
  });

  it('an invalid file shows its specific error without asking for confirmation', async () => {
    setup({ [STORAGE_KEY]: VALID });
    await settleInspector();
    const before = store!.getState();
    await choose('{not json');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByText(/not valid JSON/)).toBeInTheDocument();
    expect(store!.getState()).toBe(before);
  });

  it('a valid file asks for confirmation; cancel changes nothing', async () => {
    const { storage } = setup({ [STORAGE_KEY]: VALID });
    await settleInspector();
    const before = store!.getState();
    const log = [...storage.log];
    await choose(OTHER);
    expect(screen.getByRole('dialog')).toHaveTextContent('clears undo history');
    await click('Cancel');
    expect(store!.getState()).toBe(before);
    expect(storage.log).toEqual(log);
  });

  it('a valid file is imported after confirmation (history cleared)', async () => {
    setup({ [STORAGE_KEY]: VALID });
    await choose(OTHER);
    await click('Import');
    expect(store!.getState().history.present).toEqual(other);
    expect(store!.getState().history.past).toEqual([]);
  });
});
