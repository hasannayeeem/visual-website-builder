import type { Clock, IdGenerator } from '@/core/ids';
import type { PageDocument } from '@/core/model/schema';
import { exportFileName, isoTimestamp, serializeEnvelope } from '@/core/persistence/envelope';
import type { LoadError, NotFoundError, StorageUnavailableError } from '@/core/persistence/errors';
import {
  IMPORT_MAX_BYTES,
  loadDocumentFromText,
  type VersionConfig,
} from '@/core/persistence/pipeline';
import {
  decideStartup,
  listBackups,
  readStoredText,
  removeBackup,
  type PersistenceNotice,
} from '@/core/persistence/startup';
import { STORAGE_KEY, type StorageAdapter } from '@/core/persistence/storage';
import { err, ok, type Result } from '@/core/result';
import type { EditorStore, PersistenceState } from './editorStore';

/** Autosave debounce (SPEC §9.5). */
export const AUTOSAVE_DEBOUNCE_MS = 800;

export type PersistenceControllerOptions = {
  readonly store: EditorStore;
  readonly storage: StorageAdapter;
  readonly ids: IdGenerator;
  readonly clock: Clock;
  readonly config?: VersionConfig;
  readonly debounceMs?: number;
};

export type PersistenceController = ReturnType<typeof createPersistenceController>;

/**
 * Framework-free persistence orchestration (SPEC §9.4–§9.7): startup, autosave,
 * import/export, external changes and the consented recovery actions (P4-D5).
 * It only ever writes the persistence slice and calls the store's replace actions,
 * so it never creates undo/redo history.
 */
export function createPersistenceController(options: PersistenceControllerOptions) {
  const { store, storage, ids, clock, config } = options;
  const debounceMs = options.debounceMs ?? AUTOSAVE_DEBOUNCE_MS;
  const loadOptions = config ? { config } : {};

  let timer: ReturnType<typeof setTimeout> | undefined;
  let loadingFromStorage = false;

  const persistence = (): PersistenceState => store.getState().persistence;
  const setPersistence = (patch: Partial<PersistenceState>): void =>
    store.getState().setPersistence(patch);
  const paused = (): boolean => persistence().status === 'disabled' || persistence().externalChange;

  const cancelPendingSave = (): void => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };

  /** Writes the document that is current *now* — never a captured older one. */
  const save = (): void => {
    timer = undefined;
    if (paused()) return;
    setPersistence({ status: 'saving' });
    const text = serializeEnvelope(store.getState().history.present, isoTimestamp(clock.now()));
    const written = storage.write(STORAGE_KEY, text);
    // On failure: report and stop. The next document change retries once (no loop).
    setPersistence(
      written.ok ? { status: 'saved', error: null } : { status: 'error', error: written.error },
    );
  };

  const scheduleSave = (): void => {
    cancelPendingSave();
    setPersistence({ status: 'dirty' });
    timer = setTimeout(save, debounceMs);
  };

  // Only document changes save; persistence, selection and UI updates never do (SPEC §9.5).
  const unsubscribe = store.subscribe((state, previous) => {
    if (state.history.present === previous.history.present) return;
    if (loadingFromStorage || paused()) return;
    scheduleSave();
  });

  /** Replaces the document with data that already is what storage holds: no save. */
  const replaceFromStorage = (document: PageDocument): void => {
    cancelPendingSave();
    loadingFromStorage = true;
    try {
      store.getState().loadDocument(document);
    } finally {
      loadingFromStorage = false;
    }
  };

  const requireNotice = (kind: PersistenceNotice['kind'], action: string): void => {
    if (persistence().notice?.kind !== kind) {
      throw new Error(`${action} requires an active ${kind} notice`);
    }
  };

  /** Consented removal of the primary key; on success autosave resumes (P4-D5). */
  const removePrimary = (): Result<void, StorageUnavailableError> => {
    const removed = storage.remove(STORAGE_KEY);
    if (!removed.ok) {
      setPersistence({ error: removed.error });
      return removed;
    }
    setPersistence({ notice: null, error: null, status: 'idle' });
    scheduleSave();
    return ok(undefined);
  };

  return {
    /** Applies the SPEC §9.4 startup outcome. A newer outcome replaces any notice. */
    start(): void {
      const outcome = decideStartup({ storage, ids, clock, ...loadOptions });
      replaceFromStorage(outcome.document);
      setPersistence({
        status: outcome.status,
        error: outcome.error,
        notice: outcome.notice,
        externalChange: false,
      });
    },

    /** Saves a pending change immediately (e.g. before the page unloads). */
    flush(): void {
      if (timer === undefined) return;
      cancelPendingSave();
      save();
    },

    dispose(): void {
      cancelPendingSave();
      unsubscribe();
    },

    /**
     * JSON import (SPEC §9.7): validated by the pipeline with the 2 MB limit. On failure
     * nothing changes (document, history, selection, persistence, storage).
     */
    importText(text: string): Result<PageDocument, LoadError> {
      const loaded = loadDocumentFromText(text, { maxBytes: IMPORT_MAX_BYTES, ...loadOptions });
      if (!loaded.ok) return loaded;
      store.getState().importDocument(loaded.value.document);
      return ok(loaded.value.document);
    },

    exportJson(): { fileName: string; text: string } {
      const document = store.getState().history.present;
      const now = clock.now();
      return {
        fileName: exportFileName(document.page.title, now),
        text: serializeEnvelope(document, isoTimestamp(now)),
      };
    },

    /** Another tab wrote the primary key (SPEC §9.6): pause autosave. */
    handleExternalChange(): void {
      if (persistence().status === 'disabled') return;
      cancelPendingSave();
      setPersistence({ externalChange: true });
    },

    /** "Keep mine": resume autosave, which overwrites the other tab's data. */
    keepMine(): void {
      if (!persistence().externalChange) return;
      setPersistence({ externalChange: false });
      scheduleSave();
    },

    /** "Load newer version": validate stored data, then replace (clears history). */
    loadNewer(): Result<PageDocument, LoadError | StorageUnavailableError | NotFoundError> {
      const read = storage.read(STORAGE_KEY);
      if (!read.ok) return read;
      if (read.value === null) {
        return err({ kind: 'notFound', message: 'No stored data was found', key: STORAGE_KEY });
      }
      const loaded = loadDocumentFromText(read.value, loadOptions);
      if (!loaded.ok) return loaded;
      replaceFromStorage(loaded.value.document);
      setPersistence({ externalChange: false, status: 'saved', error: null });
      return ok(loaded.value.document);
    },

    /** "Discard stored data and start fresh" (unsupported version; user-confirmed). */
    discardStoredData(): Result<void, StorageUnavailableError> {
      requireNotice('unsupportedVersion', 'discardStoredData');
      return removePrimary();
    },

    /** "Reset storage" (backup failed; user-confirmed). */
    resetStorage(): Result<void, StorageUnavailableError> {
      requireNotice('backupFailed', 'resetStorage');
      return removePrimary();
    },

    /** Clears the informational `recovered` notice; other notices need their action. */
    dismissNotice(): void {
      if (persistence().notice?.kind === 'recovered') setPersistence({ notice: null });
    },

    readStoredText: (key: string) => readStoredText(storage, key),
    listBackups: () => listBackups(storage),
    removeBackup: (key: string) => removeBackup(storage, key),
  };
}
