import { describe, expect, it } from 'vitest';
import { px, spacingPx, type BoxStyle, type TextStyle } from '../model/primitives';
import { FONT_STACKS } from './cssValues';
import {
  boxStyleToCss,
  imageWidthToCss,
  sectionLayoutToCss,
  spacingToCss,
  textStyleToCss,
} from './styleMapping';

const zero = spacingPx(0, 0, 0, 0);

describe('spacingToCss', () => {
  it('serializes a valid spacing as a 4-value shorthand', () => {
    expect(spacingToCss(spacingPx(1, 2, 3, 4))).toBe('1px 2px 3px 4px');
  });

  it('returns null if any side is invalid', () => {
    expect(spacingToCss({ ...zero, left: { value: -5, unit: 'px' } })).toBeNull();
  });
});

describe('textStyleToCss', () => {
  it('emits only padding and margin for the minimal style', () => {
    expect(textStyleToCss({ padding: zero, margin: spacingPx(0, 0, 12, 0) })).toEqual([
      ['padding', '0px 0px 0px 0px'],
      ['margin', '0px 0px 12px 0px'],
    ]);
  });

  it('emits declarations in a stable order', () => {
    const style: TextStyle = {
      fontFamily: 'serif',
      fontSize: { value: 2, unit: 'rem' },
      fontWeight: 700,
      lineHeight: 1.4,
      textAlign: 'center',
      color: '#ABCDEF',
      backgroundColor: '#ffffff',
      padding: zero,
      margin: zero,
    };
    expect(textStyleToCss(style)).toEqual([
      ['font-family', FONT_STACKS.serif],
      ['font-size', '2rem'],
      ['font-weight', '700'],
      ['line-height', '1.4'],
      ['text-align', 'center'],
      ['color', '#abcdef'],
      ['background-color', '#ffffff'],
      ['padding', '0px 0px 0px 0px'],
      ['margin', '0px 0px 0px 0px'],
    ]);
  });

  it('drops declarations whose values fail re-validation (defense in depth)', () => {
    const tampered = {
      color: 'red;}</style><script>',
      fontSize: { value: 9999, unit: 'px' },
      padding: zero,
      margin: zero,
    } as unknown as TextStyle;
    expect(textStyleToCss(tampered)).toEqual([
      ['padding', '0px 0px 0px 0px'],
      ['margin', '0px 0px 0px 0px'],
    ]);
  });
});

describe('boxStyleToCss', () => {
  it('emits background, padding and margin', () => {
    const style: BoxStyle = {
      backgroundColor: '#F0F0F0',
      padding: spacingPx(24, 24, 24, 24),
      margin: zero,
    };
    expect(boxStyleToCss(style)).toEqual([
      ['background-color', '#f0f0f0'],
      ['padding', '24px 24px 24px 24px'],
      ['margin', '0px 0px 0px 0px'],
    ]);
  });
});

describe('sectionLayoutToCss', () => {
  it('maps a column layout to flexbox without wrapping', () => {
    expect(
      sectionLayoutToCss({
        direction: 'column',
        gap: px(16),
        alignItems: 'stretch',
        justifyContent: 'start',
      }),
    ).toEqual([
      ['display', 'flex'],
      ['flex-direction', 'column'],
      ['gap', '16px'],
      ['align-items', 'stretch'],
      ['justify-content', 'flex-start'],
    ]);
  });

  it('wraps row layouts so they reflow at narrow widths (SPEC §10.4)', () => {
    expect(
      sectionLayoutToCss({
        direction: 'row',
        gap: px(8),
        alignItems: 'center',
        justifyContent: 'space-between',
      }),
    ).toEqual([
      ['display', 'flex'],
      ['flex-direction', 'row'],
      ['flex-wrap', 'wrap'],
      ['gap', '8px'],
      ['align-items', 'center'],
      ['justify-content', 'space-between'],
    ]);
  });
});

describe('imageWidthToCss', () => {
  it('emits width when valid and nothing when invalid', () => {
    expect(imageWidthToCss({ value: 100, unit: '%' })).toEqual([['width', '100%']]);
    expect(imageWidthToCss({ value: 5, unit: 'px' })).toEqual([]);
  });
});
