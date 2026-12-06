import { describe, expect, it, vi } from 'vitest';
import { subscribeToStorageKey } from './storageEvents';

const fire = (key: string | null) =>
  window.dispatchEvent(new StorageEvent('storage', { key, newValue: 'x' }));

describe('subscribeToStorageKey (SPEC §9.6)', () => {
  it('notifies when another tab changes the watched key or clears storage', () => {
    const onChange = vi.fn();
    const unsubscribe = subscribeToStorageKey('aiwb:document', onChange);
    fire('aiwb:document');
    fire(null); // localStorage.clear() in another tab
    expect(onChange).toHaveBeenCalledTimes(2);
    unsubscribe();
  });

  it('ignores other keys, including backups', () => {
    const onChange = vi.fn();
    const unsubscribe = subscribeToStorageKey('aiwb:document', onChange);
    fire('aiwb:document:backup:2026');
    fire('unrelated');
    expect(onChange).not.toHaveBeenCalled();
    unsubscribe();
  });

  it('stops notifying after unsubscribe', () => {
    const onChange = vi.fn();
    subscribeToStorageKey('aiwb:document', onChange)();
    fire('aiwb:document');
    expect(onChange).not.toHaveBeenCalled();
  });
});
