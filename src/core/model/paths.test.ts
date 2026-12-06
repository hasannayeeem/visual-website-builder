import { describe, expect, it } from 'vitest';
import { patchAtPath, valueAtPath } from './paths';

describe('patchAtPath', () => {
  it('builds a nested patch from a dot path', () => {
    expect(patchAtPath('text', 'Hi')).toEqual({ text: 'Hi' });
    expect(patchAtPath('style.fontSize', { value: 2, unit: 'rem' })).toEqual({
      style: { fontSize: { value: 2, unit: 'rem' } },
    });
    expect(patchAtPath('style.padding.top', 4)).toEqual({ style: { padding: { top: 4 } } });
  });

  it('keeps undefined (used to clear optional fields)', () => {
    const patch = patchAtPath('style.color', undefined);
    expect(patch).toEqual({ style: { color: undefined } });
    expect(Object.hasOwn(patch.style as object, 'color')).toBe(true);
  });
});

describe('valueAtPath', () => {
  const props = { text: 'a', style: { padding: { top: 1 }, color: '#fff' } };

  it('reads nested values', () => {
    expect(valueAtPath(props, 'text')).toBe('a');
    expect(valueAtPath(props, 'style.padding.top')).toBe(1);
    expect(valueAtPath(props, 'style.color')).toBe('#fff');
  });

  it('returns undefined for missing paths and never reads inherited properties', () => {
    expect(valueAtPath(props, 'style.fontSize')).toBeUndefined();
    expect(valueAtPath(props, 'text.length')).toBeUndefined();
    expect(valueAtPath(props, 'constructor')).toBeUndefined();
    expect(valueAtPath(props, 'style.toString')).toBeUndefined();
    expect(valueAtPath(null, 'a')).toBeUndefined();
  });
});
