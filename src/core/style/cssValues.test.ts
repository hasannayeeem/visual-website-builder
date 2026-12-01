import { describe, expect, it } from 'vitest';
import {
  FONT_FAMILIES,
  FONT_STACKS,
  LENGTH_SPECS,
  serializeAlignItems,
  serializeColor,
  serializeDirection,
  serializeFontFamily,
  serializeFontWeight,
  serializeJustifyContent,
  serializeLength,
  serializeLineHeight,
  serializeTextAlign,
} from './cssValues';

describe('serializeColor', () => {
  it.each(['#fff', '#FFF', '#a1b2c3', '#A1B2C3', '#a1b2c3d4'])(
    'accepts %s and lowercases it',
    (c) => {
      expect(serializeColor(c)).toBe(c.toLowerCase());
    },
  );

  it.each([
    'red',
    '#ff',
    '#ffff',
    '#fffff',
    '#ggg',
    '#fff;}',
    ' #fff',
    '#fff ',
    'url(javascript:alert(1))',
    'expression(alert(1))',
    'red;}</style><script>',
    '',
    42,
    null,
    undefined,
    {},
  ])('rejects %j', (c) => {
    expect(serializeColor(c)).toBeNull();
  });
});

describe('serializeLength', () => {
  it('serializes a value within range for an allowed unit', () => {
    expect(serializeLength({ value: 16, unit: 'px' }, 'fontSize')).toBe('16px');
    expect(serializeLength({ value: 1.5, unit: 'rem' }, 'fontSize')).toBe('1.5rem');
    expect(serializeLength({ value: 50, unit: '%' }, 'imageWidth')).toBe('50%');
  });

  it('accepts both range boundaries for every unit of every spec', () => {
    for (const [name, spec] of Object.entries(LENGTH_SPECS)) {
      for (const [unit, [min, max]] of Object.entries(spec)) {
        const specName = name as keyof typeof LENGTH_SPECS;
        expect(serializeLength({ value: min, unit }, specName)).toBe(`${min}${unit}`);
        expect(serializeLength({ value: max, unit }, specName)).toBe(`${max}${unit}`);
      }
    }
  });

  it('rejects values just outside the range', () => {
    expect(serializeLength({ value: 7.999, unit: 'px' }, 'fontSize')).toBeNull();
    expect(serializeLength({ value: 160.001, unit: 'px' }, 'fontSize')).toBeNull();
    expect(serializeLength({ value: -1, unit: 'px' }, 'spacing')).toBeNull();
  });

  it('rejects units not allowed for the spec', () => {
    expect(serializeLength({ value: 50, unit: '%' }, 'fontSize')).toBeNull();
    expect(serializeLength({ value: 1, unit: 'rem' }, 'gap')).toBeNull();
    expect(serializeLength({ value: 1, unit: 'em' }, 'spacing')).toBeNull();
    expect(serializeLength({ value: 1, unit: 'px;color:red' }, 'spacing')).toBeNull();
  });

  it.each([NaN, Infinity, -Infinity, '16', null])(
    'rejects non-finite or non-number value %j',
    (v) => {
      expect(serializeLength({ value: v, unit: 'px' }, 'spacing')).toBeNull();
    },
  );

  it.each([null, undefined, 'px', 16, [], { value: 16 }, { unit: 'px' }])(
    'rejects malformed length %j',
    (l) => {
      expect(serializeLength(l, 'spacing')).toBeNull();
    },
  );

  it('rounds to three decimals and normalizes negative zero', () => {
    expect(serializeLength({ value: 1.23456, unit: 'rem' }, 'fontSize')).toBe('1.235rem');
    expect(serializeLength({ value: -0, unit: 'px' }, 'spacing')).toBe('0px');
  });
});

describe('serializeFontFamily', () => {
  it('maps every family key to its constant stack', () => {
    for (const family of FONT_FAMILIES) {
      expect(serializeFontFamily(family)).toBe(FONT_STACKS[family]);
    }
  });

  it('font stacks contain no characters that could break out of a declaration', () => {
    for (const stack of Object.values(FONT_STACKS)) {
      expect(stack).not.toMatch(/[;{}<>\\]/);
    }
  });

  it.each(['Comic Sans', 'system;', '', 'toString', '__proto__', 1, null])('rejects %j', (f) => {
    expect(serializeFontFamily(f)).toBeNull();
  });
});

describe('enum serializers', () => {
  it('serializeFontWeight', () => {
    expect(serializeFontWeight(400)).toBe('400');
    expect(serializeFontWeight(700)).toBe('700');
    expect(serializeFontWeight(450)).toBeNull();
    expect(serializeFontWeight('700')).toBeNull();
  });

  it('serializeTextAlign', () => {
    expect(serializeTextAlign('justify')).toBe('justify');
    expect(serializeTextAlign('start')).toBeNull();
  });

  it('serializeAlignItems maps to flexbox keywords', () => {
    expect(serializeAlignItems('start')).toBe('flex-start');
    expect(serializeAlignItems('end')).toBe('flex-end');
    expect(serializeAlignItems('center')).toBe('center');
    expect(serializeAlignItems('stretch')).toBe('stretch');
    expect(serializeAlignItems('baseline')).toBeNull();
  });

  it('serializeJustifyContent maps to flexbox keywords', () => {
    expect(serializeJustifyContent('start')).toBe('flex-start');
    expect(serializeJustifyContent('end')).toBe('flex-end');
    expect(serializeJustifyContent('center')).toBe('center');
    expect(serializeJustifyContent('space-between')).toBe('space-between');
    expect(serializeJustifyContent('space-around')).toBeNull();
  });

  it('serializeDirection', () => {
    expect(serializeDirection('row')).toBe('row');
    expect(serializeDirection('column')).toBe('column');
    expect(serializeDirection('row-reverse')).toBeNull();
  });

  it('serializeLineHeight accepts 1–3 and rounds', () => {
    expect(serializeLineHeight(1)).toBe('1');
    expect(serializeLineHeight(3)).toBe('3');
    expect(serializeLineHeight(1.55555)).toBe('1.556');
    expect(serializeLineHeight(0.99)).toBeNull();
    expect(serializeLineHeight(3.01)).toBeNull();
    expect(serializeLineHeight(NaN)).toBeNull();
    expect(serializeLineHeight('1.5')).toBeNull();
  });
});
