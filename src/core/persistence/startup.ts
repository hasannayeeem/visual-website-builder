import type { Clock, IdGenerator } from '../ids';
import { createEmptyDocument } from '../model/factory';
import type { PageDocument } from '../model/schema';
import { err, ok, type Result } from '../result';
import { isoTimestamp } from './envelope';
import type {
  LoadError,
  NotFoundError,
  PersistenceError,
  StorageError,
  StorageUnavailableError,
} from './errors';
import { loadDocumentFromText, type VersionConfig } from './pipeline';
import {
  BACKUP_KEY_PREFIX,
  STORAGE_KEY,
  isBackupKey,
  isOwnedKey,
  type StorageAdapter,
} from './storage';

export type PersistenceStatus = 'idle' | 'dirty' | 'saving' | 'saved' | 'error' | 'disabled';

/** Recovery notices shown by the UI (SPEC §9.4, approved P4-D3). */
export type PersistenceNotice =
  | { readonly kind: 'storageUnavailable' }
  | { readonly kind: 'unsupportedVersion'; readonly version: number; readonly supported: number }
  | {
      readonly kind: 'recovered';
      readonly backupKey: string;
      /** Number of app-owned backups, or null if keys could not be enumerated. */
      readonly backupCount: number | null;
      readonly error: LoadError;
    }
  | {
      readonly kind: 'backupFailed';
      readonly error: LoadError;
      readonly storageError: StorageError;
    };

export type StartupOutcome = {
  readonly document: PageDocument;
  readonly status: PersistenceStatus;
  readonly notice: PersistenceNotice | null;
  readonly error: PersistenceError | null;
  /** True when `document` is exactly what storage holds (no save needed). */
  readonly loadedFromStorage: boolean;
};

export type StartupOptions = {
  readonly storage: StorageAdapter;
  readonly ids: IdGenerator;
  readonly clock: Clock;
  readonly config?: VersionConfig;
};

/** Upper bound on collision suffixes so the key search always terminates. */
const MAX_SUFFIX = 1000;

const notFound = (key: string): NotFoundError => ({
  kind: 'notFound',
  message: 'No stored data was found',
  key,
});

/** App-owned backup keys, oldest first (ISO timestamps sort chronologically). */
export function listBackups(storage: StorageAdapter): Result<string[], StorageUnavailableError> {
  const keys = storage.keys();
  if (!keys.ok) return keys;
  return ok(keys.value.filter(isBackupKey).sort());
}

/**
 * Writes `raw` to a new backup key and verifies it by reading it back (SPEC §9.1).
 * Never overwrites: a collision gets a numeric suffix. A byte-identical existing
 * backup is reused (P4-D7). Never deletes anything (P4-D6).
 */
function createBackup(
  storage: StorageAdapter,
  raw: string,
  nowMs: number,
): Result<{ key: string; count: number | null }, StorageError> {
  const listed = listBackups(storage);
  const existing = listed.ok ? listed.value : null;

  if (existing) {
    for (const key of existing) {
      const value = storage.read(key);
      if (value.ok && value.value === raw) return ok({ key, count: existing.length });
    }
  }

  const base = `${BACKUP_KEY_PREFIX}${isoTimestamp(nowMs)}`;
  let candidate = base;
  for (let suffix = 1; ; suffix++) {
    const probe = storage.read(candidate);
    if (!probe.ok) return err(probe.error);
    if (probe.value === null) break;
    if (probe.value === raw) return ok({ key: candidate, count: existing?.length ?? null });
    if (suffix > MAX_SUFFIX) {
      return err({ kind: 'storageUnavailable', message: 'No free backup key is available' });
    }
    candidate = `${base}-${suffix}`;
  }

  const written = storage.write(candidate, raw);
  if (!written.ok) return err(written.error);
  const check = storage.read(candidate);
  if (!check.ok) return err(check.error);
  if (check.value !== raw) {
    return err({ kind: 'storageUnavailable', message: 'The backup could not be verified' });
  }
  return ok({ key: candidate, count: existing ? existing.length + 1 : null });
}

/**
 * Startup and recovery decision (SPEC §9.4). Reads storage, runs the validation
 * pipeline, and backs up invalid data before recovering. The primary key is never
 * written or removed here (P4-D5).
 */
export function decideStartup({ storage, ids, clock, config }: StartupOptions): StartupOutcome {
  const blank = () => createEmptyDocument(ids);

  const read = storage.read(STORAGE_KEY);
  if (!read.ok) {
    return {
      document: blank(),
      status: 'disabled',
      notice: { kind: 'storageUnavailable' },
      error: read.error,
      loadedFromStorage: false,
    };
  }
  if (read.value === null) {
    return {
      document: blank(),
      status: 'idle',
      notice: null,
      error: null,
      loadedFromStorage: false,
    };
  }

  const loaded = loadDocumentFromText(read.value, config ? { config } : {});
  if (loaded.ok) {
    return {
      document: loaded.value.document,
      status: 'saved',
      notice: null,
      error: null,
      loadedFromStorage: true,
    };
  }

  const error = loaded.error;
  if (error.kind === 'unsupportedVersion') {
    return {
      document: blank(),
      status: 'disabled',
      notice: { kind: 'unsupportedVersion', version: error.version, supported: error.supported },
      error,
      loadedFromStorage: false,
    };
  }

  const backup = createBackup(storage, read.value, clock.now());
  if (backup.ok) {
    return {
      document: blank(),
      status: 'idle',
      notice: {
        kind: 'recovered',
        backupKey: backup.value.key,
        backupCount: backup.value.count,
        error,
      },
      error: null,
      loadedFromStorage: false,
    };
  }
  return {
    document: blank(),
    status: 'disabled',
    notice: { kind: 'backupFailed', error, storageError: backup.error },
    error: backup.error,
    loadedFromStorage: false,
  };
}

/** Raw text of an app-owned key, for "Download stored data" (SPEC §9.4). */
export function readStoredText(
  storage: StorageAdapter,
  key: string,
): Result<string, NotFoundError | StorageUnavailableError> {
  if (!isOwnedKey(key)) return err(notFound(key));
  const read = storage.read(key);
  if (!read.ok) return read;
  return read.value === null ? err(notFound(key)) : ok(read.value);
}

/** Explicit, user-confirmed removal of one app-owned backup (P4-D6). */
export function removeBackup(
  storage: StorageAdapter,
  key: string,
): Result<void, NotFoundError | StorageUnavailableError> {
  if (!isBackupKey(key)) return err(notFound(key));
  const read = storage.read(key);
  if (!read.ok) return read;
  if (read.value === null) return err(notFound(key));
  return storage.remove(key);
}
