import { describe, expect, it } from 'vitest';
import { buildDoc } from '../model/__fixtures__/builders';
import type { Node, PageDocument } from '../model/schema';
import {
  compositeOver,
  contrastRatio,
  effectiveBackground,
  formatRatio,
  meetsContrast,
  parseHexColor,
  relativeLuminance,
  textContrast,
} from './contrast';

const WHITE = { r: 255, g: 255, b: 255, a: 1 };
const BLACK = { r: 0, g: 0, b: 0, a: 1 };
const grey = (v: number) => ({ r: v, g: v, b: v, a: 1 });

/**
 * Reference values: computed independently with the WCAG 2.x formula in a throwaway script
 * (sRGB linearisation with the 0.04045 knee, L = 0.2126 R + 0.7152 G + 0.0722 B,
 * ratio = (L1 + 0.05) / (L2 + 0.05)), and they agree with the commonly published values:
 * #767676 on white is the darkest grey that passes AA (4.54), #777777 just fails (4.48).
 */
describe('contrast: WCAG relative luminance and ratio', () => {
  it('parses 3-, 6- and 8-digit hex colors, case-insensitively', () => {
    expect(parseHexColor('#fff')).toEqual(WHITE);
    expect(parseHexColor('#0958D9')).toEqual({ r: 9, g: 88, b: 217, a: 1 });
    expect(parseHexColor('#00000080')).toEqual({ r: 0, g: 0, b: 0, a: 128 / 255 });
    expect(parseHexColor('#000000e0')?.a).toBeCloseTo(224 / 255, 12);
  });

  it('rejects anything that is not a schema hex color', () => {
    for (const bad of ['', 'fff', '#ff', '#ffff', '#fffff', '#gggggg', 'red', '#fffffff']) {
      expect(parseHexColor(bad)).toBeNull();
    }
  });

  it('gives luminance 0 for black and 1 for white', () => {
    expect(relativeLuminance(BLACK)).toBe(0);
    expect(relativeLuminance(WHITE)).toBeCloseTo(1, 12);
  });

  it('matches the reference pairs', () => {
    expect(contrastRatio(BLACK, WHITE)).toBeCloseTo(21, 10);
    expect(contrastRatio(WHITE, WHITE)).toBe(1);
    expect(contrastRatio(grey(0x76), WHITE)).toBeCloseTo(4.5422, 4);
    expect(contrastRatio(grey(0x77), WHITE)).toBeCloseTo(4.4781, 4);
    expect(contrastRatio(grey(0x95), WHITE)).toBeCloseTo(2.9953, 4);
    expect(contrastRatio(grey(0x94), WHITE)).toBeCloseTo(3.0335, 4);
    // The default Button: white on #0958d9.
    expect(contrastRatio(WHITE, { r: 9, g: 88, b: 217, a: 1 })).toBeCloseTo(6.1593, 4);
  });

  it('is symmetric', () => {
    expect(contrastRatio(WHITE, grey(0x76))).toBe(contrastRatio(grey(0x76), WHITE));
  });
});

describe('contrast: alpha compositing', () => {
  it('composites a translucent color over an opaque one, without rounding channels', () => {
    // #000000e0 over white: 255 × (1 − 224/255) = 31 per channel.
    const pageText = compositeOver(parseHexColor('#000000e0')!, WHITE);
    expect(pageText.a).toBe(1);
    expect(pageText.r).toBeCloseTo(31, 10);
    expect(contrastRatio(pageText, WHITE)).toBeCloseTo(16.483, 3);
    // #00000080 over white: 255 × 127/255 = 127.
    expect(compositeOver(parseHexColor('#00000080')!, WHITE).r).toBeCloseTo(127, 10);
  });

  it('a fully transparent color takes the color beneath it', () => {
    expect(compositeOver(parseHexColor('#00000000')!, WHITE)).toEqual(WHITE);
  });

  it('an opaque color hides what is beneath it', () => {
    expect(compositeOver(grey(10), WHITE)).toEqual(grey(10));
  });
});

describe('contrast: threshold comparison and display', () => {
  it('compares unrounded ratios against 4.5 (normal) and 3 (large)', () => {
    expect(meetsContrast(4.5, false)).toBe(true);
    expect(meetsContrast(4.4999, false)).toBe(false);
    expect(meetsContrast(3, true)).toBe(true);
    expect(meetsContrast(2.9999, true)).toBe(false);
    expect(meetsContrast(4.4999, true)).toBe(true);
  });

  it('truncates the displayed ratio to 2 decimals, so a failing ratio never shows as passing', () => {
    expect(formatRatio(4.4999)).toBe('4.49');
    expect(formatRatio(2.9999)).toBe('2.99');
    expect(formatRatio(4.5)).toBe('4.50');
    expect(formatRatio(21)).toBe('21.00');
    expect(formatRatio(1)).toBe('1.00');
  });
});

/** One Section `s` with one child `n`, with the given styles merged in. */
function docWith(
  child: Node['type'] & ('heading' | 'text' | 'button'),
  childColors: { color?: string; backgroundColor?: string },
  sectionBackground?: string,
): PageDocument {
  const doc = buildDoc([{ id: 's', children: [{ id: 'n', type: child }] }]);
  const section = doc.nodes.s;
  const node = doc.nodes.n;
  if (section?.type !== 'section' || !node || node.type === 'section' || node.type === 'image') {
    throw new Error('fixture');
  }
  const style = { ...node.props.style };
  delete style.color;
  delete style.backgroundColor;
  Object.assign(style, childColors);
  return {
    ...doc,
    nodes: {
      s: {
        ...section,
        props: {
          ...section.props,
          style: sectionBackground
            ? { ...section.props.style, backgroundColor: sectionBackground }
            : section.props.style,
        },
      },
      n: { ...node, props: { ...node.props, style } } as Node,
    },
  };
}

describe('contrast: effective background and text contrast', () => {
  it('uses the page background (white) when no layer sets one', () => {
    expect(effectiveBackground(docWith('text', {}), 'n')).toEqual(WHITE);
  });

  it('uses the Section background when the node has none', () => {
    expect(effectiveBackground(docWith('text', {}, '#000000'), 'n')).toEqual(BLACK);
  });

  it('a transparent node background falls through to the Section', () => {
    expect(
      effectiveBackground(docWith('text', { backgroundColor: '#ffffff00' }, '#000'), 'n'),
    ).toEqual(BLACK);
  });

  it('an alpha Section background is composited over white', () => {
    expect(effectiveBackground(docWith('text', {}, '#00000080'), 'n').r).toBeCloseTo(127, 10);
  });

  it('an alpha node background is composited over an alpha Section over white', () => {
    // Section #00000080 over white = 127; node #ffffff80 over 127 = 255·α + 127·(1 − α).
    const alpha = 128 / 255;
    const bg = effectiveBackground(
      docWith('text', { backgroundColor: '#ffffff80' }, '#00000080'),
      'n',
    );
    expect(bg.r).toBeCloseTo(255 * alpha + 127 * (1 - alpha), 10);
    expect(bg.a).toBe(1);
  });

  it('text with no color inherits the page color #000000e0 (Text and Button)', () => {
    for (const type of ['text', 'button'] as const) {
      expect(textContrast(docWith(type, {}), 'n')).toBeCloseTo(16.483, 3);
    }
  });

  it("a Button's own background is its effective background", () => {
    // White on #0958d9 (the default Button) inside a black Section.
    const doc = docWith('button', { color: '#ffffff', backgroundColor: '#0958d9' }, '#000000');
    expect(textContrast(doc, 'n')).toBeCloseTo(6.1593, 4);
  });

  it('translucent text is composited over the effective background', () => {
    // #00000080 text on white = #7f7f7f-ish on white ≈ 4.0041.
    expect(textContrast(docWith('text', { color: '#00000080' }), 'n')).toBeCloseTo(4.0041, 4);
  });

  it('fully transparent text has ratio 1', () => {
    expect(textContrast(docWith('heading', { color: '#00000000' }), 'n')).toBe(1);
  });

  it('returns null for nodes without text (Image, Section) or unknown IDs', () => {
    const doc = buildDoc([{ id: 's', children: [{ id: 'i', type: 'image' }] }]);
    expect(textContrast(doc, 'i')).toBeNull();
    expect(textContrast(doc, 's')).toBeNull();
    expect(textContrast(doc, 'missing')).toBeNull();
  });
});
