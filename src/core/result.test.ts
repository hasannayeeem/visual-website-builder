import { describe, expect, it } from 'vitest';
import { err, isErr, isOk, ok, type Result } from './result';

describe('Result', () => {
  it('ok() wraps a value', () => {
    const result: Result<number, string> = ok(42);

    expect(isOk(result)).toBe(true);
    expect(isErr(result)).toBe(false);
    expect(result).toEqual({ ok: true, value: 42 });
  });

  it('err() wraps an error', () => {
    const result: Result<number, string> = err('invalid');

    expect(isOk(result)).toBe(false);
    expect(isErr(result)).toBe(true);
    expect(result).toEqual({ ok: false, error: 'invalid' });
  });

  it('narrows the type through the ok discriminant', () => {
    const result: Result<number, string> = ok(1);

    const value = result.ok ? result.value : -1;

    expect(value).toBe(1);
  });
});
