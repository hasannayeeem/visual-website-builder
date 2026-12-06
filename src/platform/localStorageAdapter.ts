import type { QuotaExceededError, StorageUnavailableError } from '@/core/persistence/errors';
import type { StorageAdapter } from '@/core/persistence/storage';
import { err, ok, type Result } from '@/core/result';

const UNAVAILABLE: StorageUnavailableError = {
  kind: 'storageUnavailable',
  message: 'Browser storage is unavailable',
};
const QUOTA: QuotaExceededError = { kind: 'quotaExceeded', message: 'Browser storage is full' };

const QUOTA_NAMES: ReadonlySet<string> = new Set([
  'QuotaExceededError',
  'NS_ERROR_DOM_QUOTA_REACHED',
]);
const QUOTA_CODES: ReadonlySet<number> = new Set([22, 1014]);

function isQuotaError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const { name, code } = error as { name?: unknown; code?: unknown };
  return (
    (typeof name === 'string' && QUOTA_NAMES.has(name)) ||
    (typeof code === 'number' && QUOTA_CODES.has(code))
  );
}

/**
 * localStorage adapter (SPEC §9.1). Every call is wrapped: accessing or using
 * localStorage can throw (privacy modes, disabled storage, quota), and the adapter
 * never throws.
 */
export function createLocalStorageAdapter(
  getStorage: () => Storage = () => window.localStorage,
): StorageAdapter {
  const attempt = <T>(action: (storage: Storage) => T): Result<T, StorageUnavailableError> => {
    try {
      return ok(action(getStorage()));
    } catch {
      return err(UNAVAILABLE);
    }
  };

  return {
    read: (key) => attempt((storage) => storage.getItem(key)),
    write(key, value) {
      try {
        getStorage().setItem(key, value);
        return ok(undefined);
      } catch (error) {
        return err(isQuotaError(error) ? QUOTA : UNAVAILABLE);
      }
    },
    remove: (key) => attempt((storage) => storage.removeItem(key)),
    keys: () =>
      attempt((storage) => {
        const keys: string[] = [];
        for (let index = 0; index < storage.length; index++) {
          const key = storage.key(index);
          if (key !== null) keys.push(key);
        }
        return keys;
      }),
  };
}
