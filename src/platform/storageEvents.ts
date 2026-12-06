/**
 * Cross-tab change detection (SPEC §9.6). The browser fires `storage` events only in
 * other tabs, so a notification means another tab changed (or cleared) the key.
 */
export function subscribeToStorageKey(
  key: string,
  onChange: () => void,
  target: Pick<Window, 'addEventListener' | 'removeEventListener'> = window,
): () => void {
  const listener = (event: StorageEvent): void => {
    // key === null means another tab called localStorage.clear().
    if (event.key === key || event.key === null) onChange();
  };
  target.addEventListener('storage', listener);
  return () => target.removeEventListener('storage', listener);
}
