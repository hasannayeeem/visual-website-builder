import { beforeEach, describe, expect, it } from 'vitest';
import { createLocalStorageAdapter } from './localStorageAdapter';

beforeEach(() => {
  window.localStorage.clear();
});

/** A Storage whose methods throw the given error. */
const throwingStorage = (error: unknown): Storage =>
  ({
    get length(): number {
      throw error;
    },
    key: () => {
      throw error;
    },
    getItem: () => {
      throw error;
    },
    setItem: () => {
      throw error;
    },
    removeItem: () => {
      throw error;
    },
    clear: () => {},
  }) as Storage;

describe('createLocalStorageAdapter', () => {
  it('reads, writes, removes and lists keys in window.localStorage', () => {
    const adapter = createLocalStorageAdapter();
    expect(adapter.read('a')).toEqual({ ok: true, value: null });
    expect(adapter.write('a', '1')).toEqual({ ok: true, value: undefined });
    expect(window.localStorage.getItem('a')).toBe('1');
    expect(adapter.read('a')).toEqual({ ok: true, value: '1' });
    adapter.write('b', '2');
    expect(adapter.keys()).toMatchObject({ ok: true, value: expect.arrayContaining(['a', 'b']) });
    expect(adapter.remove('a')).toEqual({ ok: true, value: undefined });
    expect(window.localStorage.getItem('a')).toBeNull();
  });

  it('reports storageUnavailable when accessing localStorage itself throws (privacy modes)', () => {
    const adapter = createLocalStorageAdapter(() => {
      throw new DOMException('denied', 'SecurityError');
    });
    expect(adapter.read('a')).toMatchObject({ ok: false, error: { kind: 'storageUnavailable' } });
    expect(adapter.write('a', '1')).toMatchObject({
      ok: false,
      error: { kind: 'storageUnavailable' },
    });
    expect(adapter.remove('a')).toMatchObject({ ok: false, error: { kind: 'storageUnavailable' } });
    expect(adapter.keys()).toMatchObject({ ok: false, error: { kind: 'storageUnavailable' } });
  });

  it.each([
    ['DOMException QuotaExceededError', new DOMException('full', 'QuotaExceededError')],
    [
      'Firefox NS_ERROR_DOM_QUOTA_REACHED',
      Object.assign(new Error('full'), { name: 'NS_ERROR_DOM_QUOTA_REACHED' }),
    ],
    ['legacy code 22', Object.assign(new Error('full'), { code: 22 })],
    ['legacy Firefox code 1014', Object.assign(new Error('full'), { code: 1014 })],
  ])('classifies %s on write as quotaExceeded', (_label, error) => {
    const adapter = createLocalStorageAdapter(() => throwingStorage(error));
    expect(adapter.write('a', '1')).toMatchObject({ ok: false, error: { kind: 'quotaExceeded' } });
  });

  it.each([new Error('boom'), 'not an error', null])(
    'classifies other write failures (%j) as storageUnavailable',
    (error) => {
      const adapter = createLocalStorageAdapter(() => throwingStorage(error));
      expect(adapter.write('a', '1')).toMatchObject({
        ok: false,
        error: { kind: 'storageUnavailable' },
      });
    },
  );

  it('turns read, remove and key-enumeration exceptions into storageUnavailable (never throws)', () => {
    const adapter = createLocalStorageAdapter(() => throwingStorage(new Error('boom')));
    expect(adapter.read('a')).toMatchObject({ ok: false, error: { kind: 'storageUnavailable' } });
    expect(adapter.remove('a')).toMatchObject({ ok: false, error: { kind: 'storageUnavailable' } });
    expect(adapter.keys()).toMatchObject({ ok: false, error: { kind: 'storageUnavailable' } });
  });
});
