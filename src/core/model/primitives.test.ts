import { describe, expect, it } from 'vitest';
import { LENGTH_SPECS, type LengthSpecName } from '../style/cssValues';
import {
  BoxStyleSchema,
  ColorSchema,
  SpacingSchema,
  TextStyleSchema,
  lengthSchema,
  px,
  spacingPx,
} from './primitives';

describe('lengthSchema', () => {
  it('accepts every unit of every spec at both boundaries and rejects just outside', () => {
    for (const name of Object.keys(LENGTH_SPECS) as LengthSpecName[]) {
      const schema = lengthSchema(name);
      for (const [unit, [min, max]] of Object.entries(LENGTH_SPECS[name])) {
        expect(schema.safeParse({ value: min, unit }).success).toBe(true);
        expect(schema.safeParse({ value: max, unit }).success).toBe(true);
        expect(schema.safeParse({ value: min - 0.001, unit }).success).toBe(false);
        expect(schema.safeParse({ value: max + 0.001, unit }).success).toBe(false);
      }
    }
  });

  it('rejects disallowed units, non-finite numbers and extra keys', () => {
    const fontSize = lengthSchema('fontSize');
    expect(fontSize.safeParse({ value: 50, unit: '%' }).success).toBe(false);
    expect(fontSize.safeParse({ value: Infinity, unit: 'px' }).success).toBe(false);
    expect(fontSize.safeParse({ value: NaN, unit: 'px' }).success).toBe(false);
    expect(fontSize.safeParse({ value: 16, unit: 'px', extra: 1 }).success).toBe(false);
    expect(fontSize.safeParse('16px').success).toBe(false);
  });
});

describe('ColorSchema', () => {
  it('accepts hex colors and rejects anything else', () => {
    expect(ColorSchema.safeParse('#0958D9').success).toBe(true);
    expect(ColorSchema.safeParse('red').success).toBe(false);
    expect(ColorSchema.safeParse('#fff;}').success).toBe(false);
  });
});

describe('SpacingSchema', () => {
  it('requires all four sides with spacing ranges', () => {
    expect(SpacingSchema.safeParse(spacingPx(0, 400, 0, 0)).success).toBe(true);
    expect(SpacingSchema.safeParse(spacingPx(0, 401, 0, 0)).success).toBe(false);
    expect(SpacingSchema.safeParse({ top: px(0), right: px(0), bottom: px(0) }).success).toBe(
      false,
    );
    expect(
      SpacingSchema.safeParse({ ...spacingPx(0, 0, 0, 0), left: { value: 10, unit: '%' } }).success,
    ).toBe(false);
  });
});

describe('TextStyleSchema', () => {
  const base = { padding: spacingPx(0, 0, 0, 0), margin: spacingPx(0, 0, 0, 0) };

  it('accepts the minimal style (all typography optional)', () => {
    expect(TextStyleSchema.safeParse(base).success).toBe(true);
  });

  it('accepts a fully specified style', () => {
    const full = {
      ...base,
      fontFamily: 'serif',
      fontSize: { value: 2, unit: 'rem' },
      fontWeight: 700,
      lineHeight: 1.5,
      textAlign: 'center',
      color: '#111111',
      backgroundColor: '#ffffff',
    };
    expect(TextStyleSchema.safeParse(full).success).toBe(true);
  });

  it.each([
    ['fontFamily', 'Comic Sans'],
    ['fontSize', { value: 4, unit: 'px' }],
    ['fontWeight', 450],
    ['lineHeight', 3.5],
    ['textAlign', 'start'],
    ['color', 'red'],
    ['backgroundColor', 'transparent'],
    ['unknownKey', 1],
  ])('rejects invalid %s', (key, value) => {
    expect(TextStyleSchema.safeParse({ ...base, [key]: value }).success).toBe(false);
  });
});

describe('BoxStyleSchema', () => {
  it('accepts background, padding and margin only', () => {
    const base = { padding: spacingPx(1, 2, 3, 4), margin: spacingPx(0, 0, 0, 0) };
    expect(BoxStyleSchema.safeParse(base).success).toBe(true);
    expect(BoxStyleSchema.safeParse({ ...base, backgroundColor: '#fafafa' }).success).toBe(true);
    expect(BoxStyleSchema.safeParse({ ...base, color: '#000000' }).success).toBe(false);
  });
});

describe('helpers', () => {
  it('px and spacingPx build plain length objects', () => {
    expect(px(4)).toEqual({ value: 4, unit: 'px' });
    expect(spacingPx(1, 2, 3, 4)).toEqual({
      top: px(1),
      right: px(2),
      bottom: px(3),
      left: px(4),
    });
  });
});
