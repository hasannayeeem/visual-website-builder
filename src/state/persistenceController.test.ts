import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { buildDoc, sequentialIds } from '@/core/model/__fixtures__/builders';
import { deepEqual } from '@/core/model/equality';
import { createEmptyDocument } from '@/core/model/factory';
import { updatePageSettings } from '@/core/model/operations';
import { PageDocumentSchema, type PageDocument } from '@/core/model/schema';
import { isoTimestamp, serializeEnvelope } from '@/core/persistence/envelope';
import {
  IMPORT_MAX_BYTES,
  loadDocumentFromText,
  type VersionConfig,
} from '@/core/persistence/pipeline';
import {
  BACKUP_KEY_PREFIX,
  STORAGE_KEY,
  createMemoryStorage,
  type MemoryStorage,
  type StorageAdapter,
} from '@/core/persistence/storage';
import { createEditorStore } from './editorStore';
import { AUTOSAVE_DEBOUNCE_MS, createPersistenceController } from './persistenceController';

const stored = buildDoc([{ id: 's1', children: [{ id: 't1', type: 'text' }] }]);
const VALID = serializeEnvelope(stored, '2026-01-01T00:00:00.000Z');
const FUTURE = VALID.replace('"schemaVersion": 1', '"schemaVersion": 9');
const other = buildDoc([{ id: 'x1', children: [{ id: 'x2', type: 'heading' }] }]);

/** Counts every write attempt, including failed ones. */
const counting = (storage: MemoryStorage) => {
  const attempts: string[] = [];
  const adapter: StorageAdapter = {
    ...storage,
    write: (key, value) => {
      attempts.push(key);
      return storage.write(key, value);
    },
  };
  return { adapter, attempts };
};

function setup(initial: Record<string, string> = {}) {
  const storage = createMemoryStorage(initial);
  const { adapter, attempts } = counting(storage);
  const ids = sequentialIds('n');
  const clock = { now: () => Date.now() };
  const store = createEditorStore({
    ids,
    clock,
    assertInvariants: true,
    initialDocument: createEmptyDocument(ids),
  });
  // Invariant: the controller keeps a single debounce timer (scheduleSave always cancels
  // before arming), so at most one autosave is ever pending. Subscribed *before* the
  // controller so it runs first on every store update and stops a timer leak at its first
  // appearance, even inside advanceTimersByTime, instead of letting it grow without bound.
  store.subscribe(() => {
    expect(vi.getTimerCount(), 'at most one autosave may be pending').toBeLessThanOrEqual(1);
  });
  const created = createPersistenceController({ store, storage: adapter, ids, clock });
  // SPEC §9.5 invariant checked after every start(): startup never schedules an autosave
  // (loaded → saved without writing; blank/recovered → waits for an edit; disabled → paused).
  // Asserting it before any test can advance time makes a regression of the document-change
  // guard (mutant M10) fail cleanly here instead of exhausting the heap.
  const controller = {
    ...created,
    start: () => {
      created.start();
      expect(vi.getTimerCount(), 'startup must not schedule an autosave').toBe(0);
    },
  };
  const persistence = () => store.getState().persistence;
  const present = () => store.getState().history.present;
  const edit = (text: string) =>
    store.getState().applyEdit((d) => updatePageSettings(d, { title: text }));
  const savedDocument = (): PageDocument | null => {
    const raw = storage.entries.get(STORAGE_KEY);
    if (raw === undefined) return null;
    const result = loadDocumentFromText(raw);
    if (!result.ok) throw new Error(`stored data invalid: ${result.error.kind}`);
    return result.value.document;
  };
  return { storage, attempts, store, controller, persistence, present, edit, savedDocument };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(Date.UTC(2026, 11, 2, 12, 0, 0));
});

afterEach(() => {
  vi.useRealTimers();
});

describe('start(): applies the SPEC §9.4 startup outcome', () => {
  it('loads a valid stored document, marks it saved, clears history, never re-saves it', () => {
    const t = setup({ [STORAGE_KEY]: VALID });
    t.controller.start();
    expect(t.present()).toEqual(stored);
    expect(t.store.getState().history.past).toEqual([]);
    expect(t.persistence()).toEqual({
      status: 'saved',
      error: null,
      externalChange: false,
      notice: null,
    });
    vi.advanceTimersByTime(10_000);
    expect(t.attempts).toEqual([]);
  });

  it('starts blank and idle when nothing is stored', () => {
    const t = setup();
    t.controller.start();
    expect(t.present().rootIds).toHaveLength(1);
    expect(t.persistence().status).toBe('idle');
    vi.advanceTimersByTime(10_000);
    expect(t.attempts).toEqual([]);
  });

  it.each([['unsupported version', { [STORAGE_KEY]: FUTURE }, 'unsupportedVersion']])(
    '%s: disabled; edits never write; stored data is untouched (P4-D5)',
    (_label, initial, kind) => {
      const t = setup(initial);
      t.controller.start();
      expect(t.persistence()).toMatchObject({ status: 'disabled', notice: { kind } });
      t.edit('changed');
      vi.advanceTimersByTime(10_000);
      t.controller.flush();
      expect(t.attempts).toEqual([]);
      expect(t.storage.entries.get(STORAGE_KEY)).toBe(FUTURE);
      expect(t.persistence().status).toBe('disabled');
    },
  );

  it('storage unavailable: disabled, notice set, no writes', () => {
    const t = setup({ [STORAGE_KEY]: VALID });
    t.storage.fail.read = 'storageUnavailable';
    t.controller.start();
    expect(t.persistence()).toMatchObject({
      status: 'disabled',
      notice: { kind: 'storageUnavailable' },
    });
    t.edit('x');
    vi.advanceTimersByTime(10_000);
    expect(t.attempts).toEqual([]);
  });

  it('recovered: backup kept; the next edit saves over the invalid primary', () => {
    const t = setup({ [STORAGE_KEY]: '{broken' });
    t.controller.start();
    const notice = t.persistence().notice;
    expect(notice).toMatchObject({ kind: 'recovered' });
    t.edit('fresh');
    vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
    expect(t.savedDocument()?.page.title).toBe('fresh');
    if (notice?.kind === 'recovered')
      expect(t.storage.entries.get(notice.backupKey)).toBe('{broken');
  });

  it('backup failed: disabled; the primary stays byte-identical even after edits', () => {
    const t = setup({ [STORAGE_KEY]: '{broken' });
    t.storage.fail.write = 'quotaExceeded';
    t.controller.start();
    expect(t.persistence()).toMatchObject({ status: 'disabled', notice: { kind: 'backupFailed' } });
    t.storage.fail.write = undefined;
    t.edit('x');
    vi.advanceTimersByTime(10_000);
    expect(t.storage.entries.get(STORAGE_KEY)).toBe('{broken');
  });

  it('a newer startup outcome replaces the previous notice', () => {
    const t = setup({ [STORAGE_KEY]: FUTURE });
    t.controller.start();
    t.storage.entries.set(STORAGE_KEY, VALID);
    t.controller.start();
    expect(t.persistence().notice).toBeNull();
  });
});

describe('autosave (SPEC §9.5)', () => {
  it(`debounces by exactly ${AUTOSAVE_DEBOUNCE_MS} ms: dirty → saving → saved`, () => {
    const t = setup();
    t.controller.start();
    // Record distinct consecutive statuses. Zustand notifies later listeners of an outer
    // update with the latest state after a nested set (the controller's 'dirty'), so a
    // naive (state, previous) comparison would see that transition twice.
    const statuses: string[] = [];
    t.store.subscribe((s) => {
      if (statuses.at(-1) !== s.persistence.status) statuses.push(s.persistence.status);
    });
    t.edit('A');
    expect(t.persistence().status).toBe('dirty');
    vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS - 1);
    expect(t.attempts).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(t.attempts).toEqual([STORAGE_KEY]);
    expect(statuses).toEqual(['dirty', 'saving', 'saved']);
    expect(deepEqual(t.savedDocument(), t.present())).toBe(true);
  });

  it('writes the envelope with the injected clock time', () => {
    const t = setup();
    t.controller.start();
    t.edit('A');
    vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
    expect(JSON.parse(t.storage.entries.get(STORAGE_KEY)!).savedAt).toBe(isoTimestamp(Date.now()));
  });

  it('restarts the debounce on every document change and saves once, with the latest document', () => {
    const t = setup();
    t.controller.start();
    t.edit('A');
    vi.advanceTimersByTime(500);
    t.edit('AB');
    vi.advanceTimersByTime(500);
    t.edit('ABC');
    vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS - 1);
    expect(t.attempts).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(t.attempts).toHaveLength(1);
    expect(t.savedDocument()?.page.title).toBe('ABC');
  });

  it('persistence-only, selection and UI updates never trigger a save', () => {
    const t = setup();
    t.controller.start();
    t.store.getState().setPersistence({ notice: { kind: 'storageUnavailable' } });
    t.store.getState().setPersistence({ notice: null, status: 'idle' });
    t.store.getState().select(t.present().rootIds[0]!);
    t.store.getState().setBreakpoint('mobile');
    // Checked before any time passes, so a regression fails here instead of hanging (M10).
    expect(vi.getTimerCount(), 'no autosave may be scheduled').toBe(0);
    vi.advanceTimersByTime(10_000);
    expect(t.attempts).toEqual([]);
  });

  describe('M10 regression: persistence-only updates never schedule an autosave (bounded: no time advanced)', () => {
    /** A loaded, saved document with nothing pending. */
    const settled = () => {
      const t = setup({ [STORAGE_KEY]: VALID });
      t.controller.start();
      expect(t.persistence().status).toBe('saved');
      expect(vi.getTimerCount(), 'startup must not schedule an autosave').toBe(0);
      return t;
    };

    it.each<[string, (t: ReturnType<typeof setup>) => void]>([
      ['status', (t) => t.store.getState().setPersistence({ status: 'error' })],
      [
        'error',
        (t) =>
          t.store.getState().setPersistence({ error: { kind: 'quotaExceeded', message: 'full' } }),
      ],
      [
        'notice',
        (t) => t.store.getState().setPersistence({ notice: { kind: 'storageUnavailable' } }),
      ],
      ['selection', (t) => t.store.getState().select('t1')],
      ['UI', (t) => t.store.getState().setBreakpoint('mobile')],
    ])('a %s update schedules nothing and writes nothing', (_label, update) => {
      const t = settled();
      update(t);
      expect(vi.getTimerCount(), 'no autosave may be scheduled').toBe(0);
      expect(t.persistence().status).not.toBe('dirty');
      expect(t.attempts).toEqual([]);
    });

    it('a completed save does not schedule another save from its own status updates', () => {
      const t = settled();
      t.edit('A');
      expect(vi.getTimerCount(), 'exactly one pending autosave').toBe(1);
      vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
      expect(t.attempts).toHaveLength(1);
      expect(t.persistence().status).toBe('saved');
      expect(vi.getTimerCount(), 'the save must not schedule a follow-up save').toBe(0);
    });
  });

  it('undo and redo are document changes and are saved', () => {
    const t = setup();
    t.controller.start();
    t.edit('A');
    vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
    t.store.getState().undo();
    vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
    expect(t.savedDocument()?.page.title).toBe('Untitled page');
  });

  it.each(['quotaExceeded', 'storageUnavailable'] as const)(
    '%s: status error, no retry loop; the next edit retries once; success clears the error',
    (kind) => {
      const t = setup();
      t.controller.start();
      t.storage.fail.write = kind;
      t.edit('A');
      vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
      expect(t.persistence()).toMatchObject({ status: 'error', error: { kind } });
      vi.advanceTimersByTime(60_000);
      expect(t.attempts).toHaveLength(1);

      t.edit('AB');
      vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
      expect(t.attempts).toHaveLength(2);

      t.storage.fail.write = undefined;
      t.edit('ABC');
      vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
      expect(t.persistence()).toMatchObject({ status: 'saved', error: null });
      expect(t.attempts).toHaveLength(3);
    },
  );

  it('flush() saves a pending change immediately; dispose() stops autosave', () => {
    const t = setup();
    t.controller.start();
    t.edit('A');
    t.controller.flush();
    expect(t.attempts).toHaveLength(1);
    t.controller.flush();
    expect(t.attempts).toHaveLength(1);
    t.edit('B');
    t.controller.dispose();
    vi.advanceTimersByTime(10_000);
    t.edit('C');
    vi.advanceTimersByTime(10_000);
    expect(t.attempts).toHaveLength(1);
  });

  it('saving never creates history entries', () => {
    const t = setup();
    t.controller.start();
    t.edit('A');
    const history = t.store.getState().history;
    vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
    expect(t.store.getState().history).toBe(history);
  });
});

describe('no stale saves', () => {
  it('a pending save never overwrites a document loaded with "Load newer version"', () => {
    const t = setup();
    t.controller.start();
    t.edit('mine (pending)');
    t.controller.handleExternalChange();
    t.storage.entries.set(STORAGE_KEY, serializeEnvelope(other, 'x'));
    expect(t.controller.loadNewer().ok).toBe(true);
    vi.advanceTimersByTime(10_000);
    expect(t.attempts).toEqual([]);
    expect(t.savedDocument()).toEqual(other);
    expect(t.present()).toEqual(other);
    expect(t.persistence()).toMatchObject({ status: 'saved', externalChange: false });
  });

  it('a pending save is replaced by a save of the imported document', () => {
    const t = setup();
    t.controller.start();
    t.edit('old (pending)');
    vi.advanceTimersByTime(400);
    expect(t.controller.importText(serializeEnvelope(other, 'x')).ok).toBe(true);
    vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
    expect(t.attempts).toHaveLength(1);
    expect(t.savedDocument()).toEqual(other);
  });

  it('a pending save is replaced by a save of the reset document', () => {
    const t = setup();
    t.controller.start();
    t.edit('old (pending)');
    t.store.getState().resetDocument();
    vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
    expect(t.attempts).toHaveLength(1);
    expect(t.savedDocument()?.page.title).toBe('Untitled page');
  });

  it('start() cancels a pending save before loading', () => {
    const t = setup();
    t.controller.start();
    t.edit('pending');
    t.storage.entries.set(STORAGE_KEY, VALID);
    t.controller.start();
    // Checked before any time passes, so a regression fails here instead of hanging (M10).
    expect(vi.getTimerCount(), 'no autosave may remain scheduled').toBe(0);
    vi.advanceTimersByTime(10_000);
    expect(t.attempts).toEqual([]);
    expect(t.present()).toEqual(stored);
  });
});

describe('importText (SPEC §9.7)', () => {
  it('replaces the document, clears history and selection, then autosaves', () => {
    const t = setup();
    t.controller.start();
    t.edit('A');
    const result = t.controller.importText(serializeEnvelope(other, 'x'));
    expect(result).toEqual({ ok: true, value: other });
    expect(t.present()).toEqual(other);
    expect(t.store.getState().history.past).toEqual([]);
    expect(t.store.getState().selection.selectedId).toBeNull();
    vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
    expect(t.savedDocument()).toEqual(other);
  });

  it.each([
    ['malformed JSON', '{', 'parse'],
    ['unsupported version', FUTURE, 'unsupportedVersion'],
    ['schema violation', VALID.replace('"Text"', '7'), 'schema'],
    ['too large', `${' '.repeat(IMPORT_MAX_BYTES)}${VALID}`, 'tooLarge'],
  ])(
    '%s: returns the error; document, history, selection and storage are unchanged',
    (_label, raw, kind) => {
      const t = setup({ [STORAGE_KEY]: VALID });
      t.controller.start();
      t.edit('A');
      t.store.getState().select('t1');
      vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
      const before = t.store.getState();
      const storedBefore = t.storage.entries.get(STORAGE_KEY);
      const listener = vi.fn();
      t.store.subscribe(listener);

      expect(t.controller.importText(raw)).toMatchObject({ ok: false, error: { kind } });

      expect(t.store.getState()).toBe(before);
      expect(listener).not.toHaveBeenCalled();
      vi.advanceTimersByTime(10_000);
      expect(t.storage.entries.get(STORAGE_KEY)).toBe(storedBefore);
    },
  );

  it('while autosave is disabled (unsupported version), import never touches storage', () => {
    const t = setup({ [STORAGE_KEY]: FUTURE });
    t.controller.start();
    expect(t.controller.importText(serializeEnvelope(other, 'x')).ok).toBe(true);
    vi.advanceTimersByTime(10_000);
    expect(t.storage.entries.get(STORAGE_KEY)).toBe(FUTURE);
  });
});

describe('version config (P4-D1) reaches startup, import and "Load newer version"', () => {
  const LegacyV1 = z.object({
    page: z.strictObject({ title: z.string(), description: z.string() }),
    rootIds: z.array(z.string()),
    nodes: z.record(z.string(), z.unknown()),
  });
  const V2: VersionConfig = {
    currentVersion: 2,
    currentSchema: PageDocumentSchema,
    legacySchemas: { 1: LegacyV1 },
    migrations: {
      1: (d) => {
        const legacy = d as z.infer<typeof LegacyV1>;
        return { ...legacy, page: { ...legacy.page, lang: 'de' } };
      },
    },
  };
  const legacyText = JSON.stringify({
    schemaVersion: 1,
    document: { ...other, page: { title: 'Legacy', description: '' } },
  });

  const setupWithConfig = (initial: Record<string, string>) => {
    const storage = createMemoryStorage(initial);
    const ids = sequentialIds('n');
    const clock = { now: () => Date.now() };
    const store = createEditorStore({
      ids,
      clock,
      assertInvariants: true,
      initialDocument: createEmptyDocument(ids),
    });
    const controller = createPersistenceController({ store, storage, ids, clock, config: V2 });
    return { store, controller, storage };
  };

  it('migrates stored legacy data at startup', () => {
    const { store, controller } = setupWithConfig({ [STORAGE_KEY]: legacyText });
    controller.start();
    expect(store.getState().history.present.page).toEqual({
      title: 'Legacy',
      description: '',
      lang: 'de',
    });
  });

  it('migrates imported and externally changed legacy data', () => {
    const { store, controller, storage } = setupWithConfig({});
    controller.start();
    expect(controller.importText(legacyText).ok).toBe(true);
    expect(store.getState().history.present.page.lang).toBe('de');

    controller.handleExternalChange();
    storage.entries.set(STORAGE_KEY, legacyText.replace('Legacy', 'Other tab'));
    expect(controller.loadNewer().ok).toBe(true);
    expect(store.getState().history.present.page).toMatchObject({ title: 'Other tab', lang: 'de' });
  });
});

describe('exportJson', () => {
  it('returns a UTC file name and text that round-trips to the current document', () => {
    const t = setup();
    t.controller.start();
    t.edit('My Page');
    const { fileName, text } = t.controller.exportJson();
    expect(fileName).toBe('my-page-20261202-1200.json');
    const loaded = loadDocumentFromText(text);
    expect(loaded.ok && deepEqual(loaded.value.document, t.present())).toBe(true);
  });
});

describe('external changes (SPEC §9.6)', () => {
  it('pauses autosave and cancels a pending save', () => {
    const t = setup();
    t.controller.start();
    t.edit('A');
    t.controller.handleExternalChange();
    expect(t.persistence().externalChange).toBe(true);
    t.edit('B');
    vi.advanceTimersByTime(10_000);
    expect(t.attempts).toEqual([]);
  });

  it('"Keep mine" resumes autosave and overwrites the other tab\'s data', () => {
    const t = setup();
    t.controller.start();
    t.edit('mine');
    t.controller.handleExternalChange();
    t.storage.entries.set(STORAGE_KEY, serializeEnvelope(other, 'x'));
    t.controller.keepMine();
    expect(t.persistence()).toMatchObject({ externalChange: false, status: 'dirty' });
    vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
    expect(t.savedDocument()?.page.title).toBe('mine');
  });

  it('"Load newer version" replaces the document and clears history without saving', () => {
    const t = setup();
    t.controller.start();
    t.edit('A');
    t.controller.handleExternalChange();
    t.storage.entries.set(STORAGE_KEY, serializeEnvelope(other, 'x'));
    expect(t.controller.loadNewer()).toEqual({ ok: true, value: other });
    expect(t.store.getState().history.past).toEqual([]);
    expect(t.persistence()).toMatchObject({ externalChange: false, status: 'saved', error: null });
  });

  it.each([
    ['invalid data', '{bad', 'parse'],
    ['a future version', FUTURE, 'unsupportedVersion'],
    ['nothing stored', null, 'notFound'],
  ])('"Load newer version" with %s returns the error and changes nothing', (_label, raw, kind) => {
    const t = setup();
    t.controller.start();
    t.edit('A');
    t.controller.handleExternalChange();
    if (raw === null) t.storage.entries.delete(STORAGE_KEY);
    else t.storage.entries.set(STORAGE_KEY, raw);
    const before = t.store.getState();
    expect(t.controller.loadNewer()).toMatchObject({ ok: false, error: { kind } });
    expect(t.store.getState()).toBe(before);
    expect(t.storage.log.filter((e) => e.key === STORAGE_KEY)).toEqual([]);
  });

  it('"Load newer version" reports read failures', () => {
    const t = setup();
    t.controller.start();
    t.controller.handleExternalChange();
    t.storage.fail.read = 'storageUnavailable';
    expect(t.controller.loadNewer()).toMatchObject({
      ok: false,
      error: { kind: 'storageUnavailable' },
    });
  });

  it('is ignored while autosave is disabled', () => {
    const t = setup({ [STORAGE_KEY]: FUTURE });
    t.controller.start();
    const before = t.store.getState();
    t.controller.handleExternalChange();
    expect(t.store.getState()).toBe(before);
  });

  it('keepMine() without an external change does nothing', () => {
    const t = setup();
    t.controller.start();
    const before = t.store.getState();
    t.controller.keepMine();
    expect(t.store.getState()).toBe(before);
  });
});

describe('consented destructive actions (P4-D5)', () => {
  it('discardStoredData() removes the unsupported data, clears the notice and re-enables autosave', () => {
    const t = setup({ [STORAGE_KEY]: FUTURE });
    t.controller.start();
    t.edit('new work');
    expect(t.controller.discardStoredData()).toEqual({ ok: true, value: undefined });
    expect(t.persistence()).toMatchObject({ notice: null, error: null, status: 'dirty' });
    vi.advanceTimersByTime(AUTOSAVE_DEBOUNCE_MS);
    expect(t.savedDocument()?.page.title).toBe('new work');
  });

  it('resetStorage() removes the unbackupable data after a backup failure', () => {
    const t = setup({ [STORAGE_KEY]: '{broken' });
    t.storage.fail.write = 'quotaExceeded';
    t.controller.start();
    t.storage.fail.write = undefined;
    expect(t.controller.resetStorage().ok).toBe(true);
    expect(t.storage.log).toContainEqual({ op: 'remove', key: STORAGE_KEY });
    expect(t.persistence().notice).toBeNull();
  });

  it('a failed removal keeps the notice and autosave disabled, and reports the error', () => {
    const t = setup({ [STORAGE_KEY]: FUTURE });
    t.controller.start();
    t.storage.fail.remove = 'storageUnavailable';
    expect(t.controller.discardStoredData()).toMatchObject({
      ok: false,
      error: { kind: 'storageUnavailable' },
    });
    expect(t.persistence()).toMatchObject({
      status: 'disabled',
      notice: { kind: 'unsupportedVersion' },
      error: { kind: 'storageUnavailable' },
    });
    expect(t.storage.entries.get(STORAGE_KEY)).toBe(FUTURE);
  });

  it('calling a consent action without its notice is a programmer error (throws, nothing removed)', () => {
    const t = setup({ [STORAGE_KEY]: VALID });
    t.controller.start();
    expect(() => t.controller.discardStoredData()).toThrow(/unsupportedVersion/);
    expect(() => t.controller.resetStorage()).toThrow(/backupFailed/);
    expect(t.storage.entries.get(STORAGE_KEY)).toBe(VALID);
  });

  it('consent actions never create history entries', () => {
    const t = setup({ [STORAGE_KEY]: FUTURE });
    t.controller.start();
    t.edit('x');
    const history = t.store.getState().history;
    t.controller.discardStoredData();
    expect(t.store.getState().history).toBe(history);
  });
});

describe('notices and stored data access', () => {
  it('dismissNotice() clears only the recovered notice', () => {
    const t = setup({ [STORAGE_KEY]: '{broken' });
    t.controller.start();
    t.controller.dismissNotice();
    expect(t.persistence().notice).toBeNull();

    const u = setup({ [STORAGE_KEY]: FUTURE });
    u.controller.start();
    const before = u.store.getState();
    u.controller.dismissNotice();
    expect(u.store.getState()).toBe(before);
  });

  it('readStoredText, listBackups and removeBackup act on application-owned keys only', () => {
    const t = setup({ [STORAGE_KEY]: '{broken' });
    t.controller.start();
    const backups = t.controller.listBackups();
    expect(backups.ok && backups.value).toHaveLength(1);
    const key = backups.ok ? backups.value[0]! : '';
    expect(key.startsWith(BACKUP_KEY_PREFIX)).toBe(true);
    expect(t.controller.readStoredText(key)).toEqual({ ok: true, value: '{broken' });
    expect(t.controller.readStoredText('foreign')).toMatchObject({
      ok: false,
      error: { kind: 'notFound' },
    });
    expect(t.controller.removeBackup(key).ok).toBe(true);
    expect(t.controller.readStoredText(key)).toMatchObject({
      ok: false,
      error: { kind: 'notFound' },
    });
  });
});
