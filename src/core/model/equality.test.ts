import { describe, expect, it } from 'vitest';
import { deepEqual } from './equality';

describe('deepEqual', () => {
  it.each([
    [1, 1],
    ['a', 'a'],
    [null, null],
    [undefined, undefined],
    [true, true],
    [
      [1, [2, { a: 3 }]],
      [1, [2, { a: 3 }]],
    ],
    [
      { a: 1, b: { c: [1] } },
      { b: { c: [1] }, a: 1 },
    ],
    [{}, {}],
  ])('treats %j and %j as equal', (a, b) => {
    expect(deepEqual(a, b)).toBe(true);
  });

  it.each([
    [1, 2],
    [1, '1'],
    [null, undefined],
    [null, {}],
    [
      [1, 2],
      [1, 2, 3],
    ],
    [[1], { 0: 1 }],
    [{ a: 1 }, { a: 1, b: 2 }],
    [{ a: 1, b: undefined }, { a: 1 }],
    [{ a: { b: 1 } }, { a: { b: 2 } }],
    [0, -0],
  ])('treats %j and %j as different', (a, b) => {
    expect(deepEqual(a, b)).toBe(false);
  });
});
