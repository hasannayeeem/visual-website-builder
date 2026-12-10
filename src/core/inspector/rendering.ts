import { HEADING_FONT_SIZES_EM } from '../export/baseStylesheet';
import { PAGE_DEFAULTS } from '../export/pageDefaults';
import type { ButtonNode, HeadingNode, Node, TextNode } from '../model/schema';
import type { Length } from '../model/primitives';
import type { FontFamily } from '../style/cssValues';

/**
 * What a text-bearing node actually renders with (SPEC §12.3, approved P9-D2). The canvas,
 * preview and export share one base stylesheet; heading sizes come from its table, relative to
 * the page's font size, and headings keep the browser's bold weight. `inspector-rendering.spec.ts`
 * checks these values against computed styles in all three browsers (P9-D2′).
 */

const pageValue = (property: string): string => {
  const declaration = PAGE_DEFAULTS.find(([name]) => name === property);
  // PAGE_DEFAULTS is a fixed internal constant: a missing entry is a programmer error.
  if (!declaration) throw new Error(`PAGE_DEFAULTS has no ${property}`);
  return declaration[1];
};

const parsePx = (value: string): number => {
  const match = /^(\d+(?:\.\d+)?)px$/.exec(value);
  if (!match?.[1]) throw new Error(`Expected a px value, got ${value}`);
  return Number(match[1]);
};

/** The page's font size, text color and background, read from the shared defaults (P8-D2). */
export const PAGE_FONT_SIZE_PX = parsePx(pageValue('font-size'));
export const PAGE_TEXT_COLOR = pageValue('color');
export const PAGE_BACKGROUND = pageValue('background-color');

/** `rem` resolves against the root element, whose font size is the browser default. */
export const ROOT_FONT_SIZE_PX = 16;

/** Headings are bold by default; everything else is normal weight. */
export const HEADING_DEFAULT_WEIGHT = 700;
export const NORMAL_WEIGHT = 400;

/** WCAG large text: at least 24px, or at least 18.66px when bold (SPEC §12.3). */
export const LARGE_TEXT_PX = 24;
export const LARGE_BOLD_TEXT_PX = 18.66;
export const BOLD_WEIGHT = 700;

export type TextBearingNode = HeadingNode | TextNode | ButtonNode;

export const isTextBearing = (node: Node): node is TextBearingNode =>
  node.type === 'heading' || node.type === 'text' || node.type === 'button';

/** The text a node shows: a Heading's or Text's text, a Button's label. */
export const textContent = (node: TextBearingNode): string =>
  node.type === 'button' ? node.props.label : node.props.text;

/** Resolves a font-size length against the parent's font size (the page's, for every leaf). */
function lengthToPx(length: Length, parentPx: number): number {
  switch (length.unit) {
    case 'px':
      return length.value;
    case 'rem':
      return length.value * ROOT_FONT_SIZE_PX;
    case '%':
      return (length.value / 100) * parentPx;
  }
}

export function fontSizePx(node: TextBearingNode): number {
  const explicit = node.props.style.fontSize;
  if (explicit) return lengthToPx(explicit, PAGE_FONT_SIZE_PX);
  return node.type === 'heading'
    ? HEADING_FONT_SIZES_EM[node.props.level] * PAGE_FONT_SIZE_PX
    : PAGE_FONT_SIZE_PX;
}

export function fontWeight(node: TextBearingNode): number {
  return (
    node.props.style.fontWeight ??
    (node.type === 'heading' ? HEADING_DEFAULT_WEIGHT : NORMAL_WEIGHT)
  );
}

/** An unset family renders with the page's `system` stack (P9-D5). */
export const fontFamily = (node: TextBearingNode): FontFamily =>
  node.props.style.fontFamily ?? 'system';

/** The node's own color, else inherited from the page: Sections set no text color (P9-D5). */
export const textColor = (node: TextBearingNode): string =>
  node.props.style.color ?? PAGE_TEXT_COLOR;

export const isLargeText = (sizePx: number, weight: number): boolean =>
  sizePx >= LARGE_TEXT_PX || (sizePx >= LARGE_BOLD_TEXT_PX && weight >= BOLD_WEIGHT);
