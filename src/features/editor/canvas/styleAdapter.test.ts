import { describe, expect, it } from 'vitest';
import { toReactStyle } from './styleAdapter';

describe('toReactStyle (SPEC §4.4 canvas adapter)', () => {
  it('converts CSS declarations to a camel-cased React style object', () => {
    expect(
      toReactStyle([
        ['font-size', '16px'],
        ['background-color', '#ffffff'],
        ['padding', '0px 0px 12px 0px'],
        ['color', '#111111'],
      ]),
    ).toEqual({
      fontSize: '16px',
      backgroundColor: '#ffffff',
      padding: '0px 0px 12px 0px',
      color: '#111111',
    });
  });

  it('returns an empty object for no declarations', () => {
    expect(toReactStyle([])).toEqual({});
  });
});
