import { err, ok, type Result } from '../result';
import type { QuotaExceededError, StorageError, StorageUnavailableError } from './errors';

/** Storage keys (SPEC §9.1). Only these application-owned keys are ever read or removed. */
export const STORAGE_KEY = 'aiwb:document';
export const BACKUP_KEY_PREFIX = `${STORAGE_KEY}:backup:`;

export const isBackupKey = (key: string): boolean => key.startsWith(BACKUP_KEY_PREFIX);
export const isOwnedKey = (key: string): boolean => key === STORAGE_KEY || isBackupKey(key);

/** Synchronous key-value storage (SPEC §9.1; `keys()` approved P4-D2). Never throws. */
export interface StorageAdapter {
  read(key: string): Result<string | null, StorageUnavailableError>;
  write(key: string, value: string): Result<void, StorageUnavailableError | QuotaExceededError>;
  remove(key: string): Result<void, StorageUnavailableError>;
  keys(): Result<string[], StorageUnavailableError>;
}

type Kind = StorageError['kind'];
type FailureRule = Kind | ((key: string) => Kind | undefined);

export type MemoryStorage = StorageAdapter & {
  readonly entries: Map<string, string>;
  /** Failure injection for tests: per operation, optionally per key. */
  readonly fail: {
    read?: FailureRule;
    write?: FailureRule;
    remove?: FailureRule;
    keys?: FailureRule;
  };
  /** Mutating calls that reached storage, in order. */
  readonly log: { op: 'write' | 'remove'; key: string }[];
};

const failureFor = (rule: FailureRule | undefined, key: string): Kind | undefined =>
  typeof rule === 'function' ? rule(key) : rule;

const storageError = <K extends Kind>(kind: K): Extract<StorageError, { kind: K }> =>
  ({
    kind,
    message: kind === 'quotaExceeded' ? 'Storage quota exceeded' : 'Storage is unavailable',
  }) as Extract<StorageError, { kind: K }>;

const unavailable = (): StorageUnavailableError => storageError('storageUnavailable');

/** In-memory adapter for tests (and any environment without persistent storage). */
export function createMemoryStorage(initial: Record<string, string> = {}): MemoryStorage {
  const entries = new Map(Object.entries(initial));
  const fail: MemoryStorage['fail'] = {};
  const log: MemoryStorage['log'] = [];

  return {
    entries,
    fail,
    log,
    read(key) {
      if (failureFor(fail.read, key)) return err(unavailable());
      return ok(entries.get(key) ?? null);
    },
    write(key, value) {
      const failure = failureFor(fail.write, key);
      if (failure) return err(storageError(failure));
      entries.set(key, value);
      log.push({ op: 'write', key });
      return ok(undefined);
    },
    remove(key) {
      if (failureFor(fail.remove, key)) return err(unavailable());
      entries.delete(key);
      log.push({ op: 'remove', key });
      return ok(undefined);
    },
    keys() {
      if (failureFor(fail.keys, '')) return err(unavailable());
      return ok([...entries.keys()]);
    },
  };
}
