import { describe, expect, it } from 'vitest';
import { PAGE_DEFAULTS } from '../export/pageDefaults';
import { createNode } from '../model/factory';
import type { Length } from '../model/primitives';
import type { Node } from '../model/schema';
import {
  PAGE_BACKGROUND,
  PAGE_FONT_SIZE_PX,
  PAGE_TEXT_COLOR,
  fontFamily,
  fontSizePx,
  fontWeight,
  isLargeText,
  isTextBearing,
  textColor,
  textContent,
  type TextBearingNode,
} from './rendering';

const textNode = (type: 'heading' | 'text' | 'button'): TextBearingNode => {
  const node = createNode(type, 'n');
  if (!isTextBearing(node)) throw new Error('fixture');
  return node;
};

const withStyle = (node: TextBearingNode, style: Record<string, unknown>): TextBearingNode =>
  ({
    ...node,
    props: { ...node.props, style: { ...node.props.style, ...style } },
  }) as TextBearingNode;

const heading = (level: 1 | 2 | 3 | 4 | 5 | 6): TextBearingNode => {
  const node = textNode('heading');
  return { ...node, props: { ...node.props, level } } as TextBearingNode;
};

describe('rendering: page defaults come from the shared PAGE_DEFAULTS (P8-D2)', () => {
  it('reads font size, color and background from PAGE_DEFAULTS', () => {
    const value = (p: string) => PAGE_DEFAULTS.find(([name]) => name === p)?.[1];
    expect(`${PAGE_FONT_SIZE_PX}px`).toBe(value('font-size'));
    expect(PAGE_TEXT_COLOR).toBe(value('color'));
    expect(PAGE_BACKGROUND).toBe(value('background-color'));
    expect(PAGE_FONT_SIZE_PX).toBe(14);
  });
});

describe('rendering: computed font size (P9-D2)', () => {
  it('headings use the browser default em sizes × the page size', () => {
    const expected = { 1: 28, 2: 21, 3: 16.38, 4: 14, 5: 11.62, 6: 9.38 } as const;
    for (const level of [1, 2, 3, 4, 5, 6] as const) {
      expect(fontSizePx(heading(level))).toBeCloseTo(expected[level], 10);
    }
  });

  it('Text and Button default to the page size', () => {
    expect(fontSizePx(textNode('text'))).toBe(14);
    expect(fontSizePx(textNode('button'))).toBe(14);
  });

  it('an explicit size wins: px as is, rem × 16, % of the page size', () => {
    const size = (fontSize: Length) => fontSizePx(withStyle(heading(1), { fontSize }));
    expect(size({ value: 11, unit: 'px' })).toBe(11);
    expect(size({ value: 1.5, unit: 'rem' })).toBe(24);
    expect(size({ value: 50, unit: '%' })).toBe(7);
  });
});

describe('rendering: weight, family, color, text', () => {
  it('headings are bold (700) by default; Text normal; Button default props set 600', () => {
    expect(fontWeight(heading(3))).toBe(700);
    expect(fontWeight(textNode('text'))).toBe(400);
    expect(fontWeight(textNode('button'))).toBe(600);
    expect(fontWeight(withStyle(heading(1), { fontWeight: 400 }))).toBe(400);
    expect(fontWeight(withStyle(textNode('button'), { fontWeight: undefined }))).toBe(400);
  });

  it('an unset family is system', () => {
    expect(fontFamily(textNode('text'))).toBe('system');
    expect(fontFamily(withStyle(textNode('text'), { fontFamily: 'serif' }))).toBe('serif');
  });

  it('an unset color inherits the page color', () => {
    expect(textColor(textNode('text'))).toBe(PAGE_TEXT_COLOR);
    expect(textColor(textNode('button'))).toBe('#ffffff');
  });

  it('text content is the text, or the Button label', () => {
    expect(textContent(textNode('text'))).toBe('Text');
    expect(textContent(textNode('button'))).toBe('Button');
  });

  it('only Heading, Text and Button bear text', () => {
    expect(isTextBearing(createNode('image', 'i') as Node)).toBe(false);
    expect(isTextBearing(createNode('section', 's') as Node)).toBe(false);
  });
});

describe('rendering: WCAG large text boundaries', () => {
  it('24px at any weight', () => {
    expect(isLargeText(24, 400)).toBe(true);
    expect(isLargeText(23.99, 400)).toBe(false);
  });

  it('18.66px only when bold (≥ 700)', () => {
    expect(isLargeText(18.66, 700)).toBe(true);
    expect(isLargeText(18.65, 700)).toBe(false);
    expect(isLargeText(18.66, 600)).toBe(false);
  });

  it('a default h2 (21px bold) is large; a default h3 (16.38px bold) is not', () => {
    expect(isLargeText(fontSizePx(heading(2)), fontWeight(heading(2)))).toBe(true);
    expect(isLargeText(fontSizePx(heading(3)), fontWeight(heading(3)))).toBe(false);
  });
});
