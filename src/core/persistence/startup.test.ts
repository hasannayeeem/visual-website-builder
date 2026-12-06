import { describe, expect, it } from 'vitest';
import type { Clock } from '../ids';
import { buildDoc, sequentialIds } from '../model/__fixtures__/builders';
import { checkInvariants } from '../model/invariants';
import { PageDocumentSchema } from '../model/schema';
import { ok } from '../result';
import { isoTimestamp, serializeEnvelope } from './envelope';
import type { VersionConfig } from './pipeline';
import {
  decideStartup,
  listBackups,
  readStoredText,
  removeBackup,
  type StartupOutcome,
} from './startup';
import {
  BACKUP_KEY_PREFIX,
  STORAGE_KEY,
  createMemoryStorage,
  type MemoryStorage,
  type StorageAdapter,
} from './storage';

const NOW = Date.UTC(2026, 11, 2, 9, 0, 0);
const clock: Clock = { now: () => NOW };
const BACKUP_KEY = `${BACKUP_KEY_PREFIX}${isoTimestamp(NOW)}`;
const doc = buildDoc([{ id: 's1', children: [{ id: 't1', type: 'text' }] }]);
const VALID = serializeEnvelope(doc, isoTimestamp(NOW));

const start = (storage: StorageAdapter, config?: VersionConfig): StartupOutcome =>
  decideStartup({ storage, ids: sequentialIds('blank'), clock, ...(config ? { config } : {}) });

const expectBlank = (outcome: StartupOutcome) => {
  expect(outcome.document.rootIds).toEqual(['blank-1']);
  expect(checkInvariants(outcome.document)).toEqual([]);
};

describe('decideStartup: SPEC §9.4 rows', () => {
  it('no stored data → blank document, autosave enabled (idle), no writes', () => {
    const storage = createMemoryStorage();
    const outcome = start(storage);
    expectBlank(outcome);
    expect(outcome).toMatchObject({
      status: 'idle',
      notice: null,
      error: null,
      loadedFromStorage: false,
    });
    expect(storage.log).toEqual([]);
  });

  it('storage unavailable → blank, disabled, storageUnavailable notice', () => {
    const storage = createMemoryStorage({ [STORAGE_KEY]: VALID });
    storage.fail.read = 'storageUnavailable';
    const outcome = start(storage);
    expectBlank(outcome);
    expect(outcome).toMatchObject({
      status: 'disabled',
      notice: { kind: 'storageUnavailable' },
      error: { kind: 'storageUnavailable' },
    });
    expect(storage.log).toEqual([]);
  });

  it('valid stored document → loaded, saved, no writes', () => {
    const storage = createMemoryStorage({ [STORAGE_KEY]: VALID });
    const outcome = start(storage);
    expect(outcome.document).toEqual(doc);
    expect(outcome).toMatchObject({
      status: 'saved',
      notice: null,
      error: null,
      loadedFromStorage: true,
    });
    expect(storage.log).toEqual([]);
  });

  it('unsupported future version → storage is never touched (P4-D5); blank, disabled, notice', () => {
    const future = VALID.replace('"schemaVersion": 1', '"schemaVersion": 7');
    const storage = createMemoryStorage({ [STORAGE_KEY]: future });
    const outcome = start(storage);
    expectBlank(outcome);
    expect(outcome).toMatchObject({
      status: 'disabled',
      notice: { kind: 'unsupportedVersion', version: 7, supported: 1 },
      error: { kind: 'unsupportedVersion' },
    });
    expect(storage.log).toEqual([]);
    expect(storage.entries.get(STORAGE_KEY)).toBe(future);
  });

  describe('any other failure → back up first (write and verify), then recover', () => {
    it.each([
      ['malformed JSON', '{not json', 'parse'],
      ['bad envelope', '{"schemaVersion":"1","document":{}}', 'envelope'],
      ['schema violation', VALID.replace('"Text"', '42'), 'schema'],
      [
        'invariant violation',
        VALID.replace('"rootIds": [\n      "s1"\n    ]', '"rootIds": ["s1", "s1"]'),
        'invariant',
      ],
    ])(
      '%s → backup created byte-for-byte; recovered notice; autosave enabled',
      (_label, raw, kind) => {
        const storage = createMemoryStorage({ [STORAGE_KEY]: raw });
        const outcome = start(storage);
        expectBlank(outcome);
        expect(outcome).toMatchObject({
          status: 'idle',
          error: null,
          notice: { kind: 'recovered', backupKey: BACKUP_KEY, backupCount: 1, error: { kind } },
        });
        expect(storage.entries.get(BACKUP_KEY)).toBe(raw);
        expect(storage.entries.get(STORAGE_KEY)).toBe(raw); // primary untouched until the first save
      },
    );

    it('a migration failure (hypothetical v2 config) is recovered the same way', () => {
      // Hypothetical v2 app without a v1 legacy schema: the stored v1 document cannot migrate.
      const config: VersionConfig = {
        currentVersion: 2,
        currentSchema: PageDocumentSchema,
        legacySchemas: {},
        migrations: {},
      };
      const storage = createMemoryStorage({ [STORAGE_KEY]: VALID });
      expect(start(storage, config).notice).toMatchObject({
        kind: 'recovered',
        error: { kind: 'migration' },
      });
    });

    it('backup write failure → primary byte-identical, autosave disabled, backupFailed notice', () => {
      const raw = '{broken';
      const storage = createMemoryStorage({ [STORAGE_KEY]: raw });
      storage.fail.write = 'quotaExceeded';
      const outcome = start(storage);
      expectBlank(outcome);
      expect(outcome).toMatchObject({
        status: 'disabled',
        error: { kind: 'quotaExceeded' },
        notice: {
          kind: 'backupFailed',
          error: { kind: 'parse' },
          storageError: { kind: 'quotaExceeded' },
        },
      });
      expect(storage.entries.get(STORAGE_KEY)).toBe(raw);
      expect(storage.log).toEqual([]);
    });

    it('backup verification failure (read-back differs) → backupFailed, primary unchanged', () => {
      const raw = '{broken';
      const inner = createMemoryStorage({ [STORAGE_KEY]: raw });
      const lying: StorageAdapter = {
        ...inner,
        read: (key) =>
          key.startsWith(BACKUP_KEY_PREFIX) && inner.entries.has(key)
            ? ok('different')
            : inner.read(key),
      };
      const outcome = start(lying);
      expect(outcome).toMatchObject({ status: 'disabled', notice: { kind: 'backupFailed' } });
      expect(inner.entries.get(STORAGE_KEY)).toBe(raw);
    });

    it('backup read-back failure → backupFailed', () => {
      const storage = createMemoryStorage({ [STORAGE_KEY]: '{broken' });
      let backupWritten = false;
      storage.fail.read = (key) =>
        key.startsWith(BACKUP_KEY_PREFIX) && backupWritten ? 'storageUnavailable' : undefined;
      const write = storage.write.bind(storage);
      const tracking: StorageAdapter = {
        ...storage,
        write: (key, value) => {
          const result = write(key, value);
          if (key.startsWith(BACKUP_KEY_PREFIX)) backupWritten = true;
          return result;
        },
      };
      expect(start(tracking)).toMatchObject({
        status: 'disabled',
        notice: { kind: 'backupFailed' },
      });
    });
  });

  describe('backup keys and retention (P4-D2, P4-D6, P4-D7)', () => {
    const recover = (storage: MemoryStorage) => {
      const outcome = start(storage);
      if (outcome.notice?.kind !== 'recovered')
        throw new Error(`expected recovered, got ${outcome.notice?.kind}`);
      return outcome.notice;
    };

    it('never overwrites an existing backup on a timestamp collision (suffix -1, -2)', () => {
      const storage = createMemoryStorage({
        [STORAGE_KEY]: '{new',
        [BACKUP_KEY]: 'older A',
        [`${BACKUP_KEY}-1`]: 'older B',
      });
      expect(recover(storage).backupKey).toBe(`${BACKUP_KEY}-2`);
      expect(storage.entries.get(BACKUP_KEY)).toBe('older A');
      expect(storage.entries.get(`${BACKUP_KEY}-1`)).toBe('older B');
      expect(storage.entries.get(`${BACKUP_KEY}-2`)).toBe('{new');
    });

    it('reuses a byte-identical existing backup instead of writing a duplicate (P4-D7)', () => {
      const storage = createMemoryStorage({
        [STORAGE_KEY]: '{same',
        [`${BACKUP_KEY_PREFIX}2026-11-01T00:00:00.000Z`]: '{same',
        [`${BACKUP_KEY_PREFIX}2026-10-01T00:00:00.000Z`]: 'other',
      });
      const notice = recover(storage);
      expect(notice.backupKey).toBe(`${BACKUP_KEY_PREFIX}2026-11-01T00:00:00.000Z`);
      expect(notice.backupCount).toBe(2);
      expect(storage.log).toEqual([]);
    });

    it('repeated startups with the same invalid data create exactly one backup', () => {
      const storage = createMemoryStorage({ [STORAGE_KEY]: '{broken' });
      const first = recover(storage);
      const second = recover(storage);
      expect(second.backupKey).toBe(first.backupKey);
      expect(
        [...storage.entries.keys()].filter((k) => k.startsWith(BACKUP_KEY_PREFIX)),
      ).toHaveLength(1);
    });

    it('never deletes backups to enforce the threshold; reports the count instead (P4-D6)', () => {
      const existing = Object.fromEntries(
        [1, 2, 3].map((d) => [`${BACKUP_KEY_PREFIX}2026-11-0${d}T00:00:00.000Z`, `old ${d}`]),
      );
      const storage = createMemoryStorage({ [STORAGE_KEY]: '{fourth', ...existing });
      expect(recover(storage).backupCount).toBe(4);
      for (const [key, value] of Object.entries(existing))
        expect(storage.entries.get(key)).toBe(value);
      expect(storage.log.filter((entry) => entry.op === 'remove')).toEqual([]);
    });

    it('ignores keys that are not application-owned backups', () => {
      const storage = createMemoryStorage({
        [STORAGE_KEY]: '{x',
        'other-app:aiwb:document:backup:1': '{x',
        'aiwb:document:backupish': '{x',
      });
      const notice = recover(storage);
      expect(notice.backupKey).toBe(BACKUP_KEY);
      expect(notice.backupCount).toBe(1);
      expect(storage.entries.get('other-app:aiwb:document:backup:1')).toBe('{x');
    });

    it('if key enumeration fails, still backs up safely and reports an unknown count', () => {
      const storage = createMemoryStorage({ [STORAGE_KEY]: '{x', [BACKUP_KEY]: 'occupied' });
      storage.fail.keys = 'storageUnavailable';
      const notice = recover(storage);
      expect(notice.backupKey).toBe(`${BACKUP_KEY}-1`);
      expect(notice.backupCount).toBeNull();
      expect(storage.entries.get(BACKUP_KEY)).toBe('occupied');
    });

    it('if key enumeration fails, still reuses an identical backup found while probing (P4-D7)', () => {
      const storage = createMemoryStorage({ [STORAGE_KEY]: '{x', [BACKUP_KEY]: '{x' });
      storage.fail.keys = 'storageUnavailable';
      const notice = recover(storage);
      expect(notice.backupKey).toBe(BACKUP_KEY);
      expect(notice.backupCount).toBeNull();
      expect(storage.log).toEqual([]);
    });

    it('if probing a candidate key fails, the backup fails and the primary is untouched', () => {
      const storage = createMemoryStorage({ [STORAGE_KEY]: '{x' });
      storage.fail.read = (key) => (key === BACKUP_KEY ? 'storageUnavailable' : undefined);
      const outcome = start(storage);
      expect(outcome).toMatchObject({ status: 'disabled', notice: { kind: 'backupFailed' } });
      expect(storage.log).toEqual([]);
    });

    it('terminates and fails safely if every candidate key is occupied', () => {
      const inner = createMemoryStorage({ [STORAGE_KEY]: '{x' });
      const crowded: StorageAdapter = {
        ...inner,
        keys: () => ok([STORAGE_KEY]),
        read: (key) => (key.startsWith(BACKUP_KEY_PREFIX) ? ok('occupied') : inner.read(key)),
      };
      expect(start(crowded)).toMatchObject({
        status: 'disabled',
        notice: { kind: 'backupFailed' },
      });
      expect(inner.log).toEqual([]);
    });

    it('skips unreadable existing backups when looking for an identical one', () => {
      const other = `${BACKUP_KEY_PREFIX}2026-11-01T00:00:00.000Z`;
      const storage = createMemoryStorage({ [STORAGE_KEY]: '{x', [other]: '{x' });
      storage.fail.read = (key) => (key === other ? 'storageUnavailable' : undefined);
      expect(recover(storage).backupKey).toBe(BACKUP_KEY);
    });
  });
});

describe('readStoredText (Download stored data)', () => {
  const storage = createMemoryStorage({
    [STORAGE_KEY]: 'primary',
    [BACKUP_KEY]: 'backup',
    foreign: 'x',
  });

  it('returns the raw text of the primary or a backup key', () => {
    expect(readStoredText(storage, STORAGE_KEY)).toEqual(ok('primary'));
    expect(readStoredText(storage, BACKUP_KEY)).toEqual(ok('backup'));
  });

  it('returns notFound for missing or non-application keys', () => {
    expect(readStoredText(storage, `${BACKUP_KEY_PREFIX}missing`)).toMatchObject({
      ok: false,
      error: { kind: 'notFound' },
    });
    expect(readStoredText(storage, 'foreign')).toMatchObject({
      ok: false,
      error: { kind: 'notFound', key: 'foreign' },
    });
  });

  it('returns storageUnavailable on read failure instead of throwing', () => {
    const failing = createMemoryStorage({ [STORAGE_KEY]: 'x' });
    failing.fail.read = 'storageUnavailable';
    expect(readStoredText(failing, STORAGE_KEY)).toMatchObject({
      ok: false,
      error: { kind: 'storageUnavailable' },
    });
  });
});

describe('listBackups / removeBackup (explicit user actions)', () => {
  it('lists only application-owned backups, oldest first', () => {
    const storage = createMemoryStorage({
      [`${BACKUP_KEY_PREFIX}b`]: '2',
      [`${BACKUP_KEY_PREFIX}a`]: '1',
      [STORAGE_KEY]: 'p',
      other: 'x',
    });
    expect(listBackups(storage)).toEqual(ok([`${BACKUP_KEY_PREFIX}a`, `${BACKUP_KEY_PREFIX}b`]));
  });

  it('propagates key enumeration failures', () => {
    const storage = createMemoryStorage();
    storage.fail.keys = 'storageUnavailable';
    expect(listBackups(storage)).toMatchObject({
      ok: false,
      error: { kind: 'storageUnavailable' },
    });
  });

  it('removes only an existing application-owned backup', () => {
    const storage = createMemoryStorage({ [BACKUP_KEY]: 'b', [STORAGE_KEY]: 'p', other: 'x' });
    expect(removeBackup(storage, STORAGE_KEY)).toMatchObject({
      ok: false,
      error: { kind: 'notFound' },
    });
    expect(removeBackup(storage, 'other')).toMatchObject({
      ok: false,
      error: { kind: 'notFound' },
    });
    expect(removeBackup(storage, `${BACKUP_KEY_PREFIX}missing`)).toMatchObject({
      ok: false,
      error: { kind: 'notFound' },
    });
    expect(storage.log).toEqual([]);
    expect(removeBackup(storage, BACKUP_KEY)).toEqual(ok(undefined));
    expect(storage.entries.has(BACKUP_KEY)).toBe(false);
  });

  it('reports removal failures', () => {
    const storage = createMemoryStorage({ [BACKUP_KEY]: 'b' });
    storage.fail.remove = 'storageUnavailable';
    expect(removeBackup(storage, BACKUP_KEY)).toMatchObject({
      ok: false,
      error: { kind: 'storageUnavailable' },
    });
    expect(storage.entries.get(BACKUP_KEY)).toBe('b');
  });

  it('reports read failures while checking the backup', () => {
    const storage = createMemoryStorage({ [BACKUP_KEY]: 'b' });
    storage.fail.read = 'storageUnavailable';
    expect(removeBackup(storage, BACKUP_KEY)).toMatchObject({
      ok: false,
      error: { kind: 'storageUnavailable' },
    });
  });
});
