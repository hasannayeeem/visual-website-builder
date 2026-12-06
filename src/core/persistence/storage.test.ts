import { describe, expect, it } from 'vitest';
import {
  BACKUP_KEY_PREFIX,
  STORAGE_KEY,
  createMemoryStorage,
  isBackupKey,
  isOwnedKey,
} from './storage';

describe('storage keys', () => {
  it('uses the SPEC §9.1 key names', () => {
    expect(STORAGE_KEY).toBe('aiwb:document');
    expect(BACKUP_KEY_PREFIX).toBe('aiwb:document:backup:');
  });

  it('recognizes only application-owned keys', () => {
    expect(isBackupKey('aiwb:document:backup:2026-12-02T00:00:00.000Z')).toBe(true);
    expect(isBackupKey('aiwb:document')).toBe(false);
    expect(isBackupKey('other:aiwb:document:backup:x')).toBe(false);
    expect(isOwnedKey('aiwb:document')).toBe(true);
    expect(isOwnedKey('aiwb:document:backup:x')).toBe(true);
    expect(isOwnedKey('aiwb:settings')).toBe(false);
  });
});

describe('createMemoryStorage', () => {
  it('reads, writes, removes and lists keys', () => {
    const storage = createMemoryStorage({ a: '1' });
    expect(storage.read('a')).toEqual({ ok: true, value: '1' });
    expect(storage.read('missing')).toEqual({ ok: true, value: null });
    expect(storage.write('b', '2')).toEqual({ ok: true, value: undefined });
    expect(storage.keys()).toEqual({ ok: true, value: ['a', 'b'] });
    expect(storage.remove('a')).toEqual({ ok: true, value: undefined });
    expect([...storage.entries.keys()]).toEqual(['b']);
  });

  it('injects failures per operation, optionally per key', () => {
    const storage = createMemoryStorage({ a: '1', b: '2' });
    storage.fail.write = 'quotaExceeded';
    expect(storage.write('c', '3')).toMatchObject({ ok: false, error: { kind: 'quotaExceeded' } });
    expect(storage.entries.has('c')).toBe(false);

    storage.fail.read = (key) => (key === 'b' ? 'storageUnavailable' : undefined);
    expect(storage.read('a')).toEqual({ ok: true, value: '1' });
    expect(storage.read('b')).toMatchObject({ ok: false, error: { kind: 'storageUnavailable' } });

    storage.fail.remove = 'storageUnavailable';
    expect(storage.remove('a')).toMatchObject({ ok: false });
    expect(storage.entries.get('a')).toBe('1');

    storage.fail.keys = 'storageUnavailable';
    expect(storage.keys()).toMatchObject({ ok: false, error: { kind: 'storageUnavailable' } });
  });

  it('records every mutating call for assertions', () => {
    const storage = createMemoryStorage();
    storage.write('a', '1');
    storage.remove('a');
    expect(storage.log).toEqual([
      { op: 'write', key: 'a' },
      { op: 'remove', key: 'a' },
    ]);
  });
});
