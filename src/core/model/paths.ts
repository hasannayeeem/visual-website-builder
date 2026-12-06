/**
 * Dot-path helpers for property fields (`PropertyField.key`, e.g. `style.fontSize`).
 * The patch is validated by updateNodeProps/updatePageSettings, which also reject
 * prototype-sensitive keys (SPEC §3.4, approved I-2).
 */

/** `('style.fontSize', v)` → `{ style: { fontSize: v } }`. `undefined` is kept (clears a field). */
export function patchAtPath(key: string, value: unknown): Record<string, unknown> {
  return key
    .split('.')
    .reduceRight<unknown>((inner, segment) => ({ [segment]: inner }), value) as Record<
    string,
    unknown
  >;
}

/** Reads a nested value through own properties only. */
export function valueAtPath(source: unknown, key: string): unknown {
  let current: unknown = source;
  for (const segment of key.split('.')) {
    if (typeof current !== 'object' || current === null || !Object.hasOwn(current, segment)) {
      return undefined;
    }
    current = (current as Record<string, unknown>)[segment];
  }
  return current;
}
