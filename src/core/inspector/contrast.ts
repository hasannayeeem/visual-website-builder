import { getNode, locate } from '../model/queries';
import { COLOR_PATTERN } from '../style/cssValues';
import type { NodeId, PageDocument } from '../model/schema';
import { PAGE_BACKGROUND, isTextBearing, textColor } from './rendering';

/**
 * WCAG 2.x contrast (SPEC §12.3). Channels are 0–255 and never rounded, so compositing and the
 * threshold comparison stay exact; only the displayed ratio is truncated.
 */
export type Rgba = {
  readonly r: number;
  readonly g: number;
  readonly b: number;
  readonly a: number;
};

/** Parses a schema hex color (#rgb, #rrggbb, #rrggbbaa); null for anything else. */
export function parseHexColor(value: string): Rgba | null {
  if (!COLOR_PATTERN.test(value)) return null;
  const digits = value.slice(1);
  const pairs =
    digits.length === 3 ? [...digits].map((digit) => digit + digit) : (digits.match(/../g) ?? []);
  const [r = 0, g = 0, b = 0, a = 255] = pairs.map((pair) => Number.parseInt(pair, 16));
  return { r, g, b, a: a / 255 };
}

/** Source-over compositing of `top` onto an opaque `bottom`; the result is opaque. */
export function compositeOver(top: Rgba, bottom: Rgba): Rgba {
  const mix = (t: number, b: number) => t * top.a + b * (1 - top.a);
  return { r: mix(top.r, bottom.r), g: mix(top.g, bottom.g), b: mix(top.b, bottom.b), a: 1 };
}

const linear = (channel: number): number => {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

export function relativeLuminance({ r, g, b }: Rgba): number {
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

export function contrastRatio(first: Rgba, second: Rgba): number {
  const a = relativeLuminance(first);
  const b = relativeLuminance(second);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export const MIN_CONTRAST_NORMAL = 4.5;
export const MIN_CONTRAST_LARGE = 3;

/** Unrounded comparison (P9-D5): 4.4999 fails even though it would round to 4.5. */
export const meetsContrast = (ratio: number, large: boolean): boolean =>
  ratio >= (large ? MIN_CONTRAST_LARGE : MIN_CONTRAST_NORMAL);

/** Truncated, never rounded up, so a failing ratio is never displayed as a passing one. */
export const formatRatio = (ratio: number): string => (Math.floor(ratio * 100) / 100).toFixed(2);

/** Colors in the document are schema-validated; an unparsable one is a programmer error. */
function color(value: string): Rgba {
  const parsed = parseHexColor(value);
  if (!parsed) throw new Error(`Invalid color ${value}`);
  return parsed;
}

/**
 * The node's background, composited over its Section's, composited over the page (white).
 * Transparent layers therefore fall through to the layer beneath.
 */
export function effectiveBackground(doc: PageDocument, nodeId: NodeId): Rgba {
  let background = color(PAGE_BACKGROUND);
  const node = getNode(doc, nodeId);
  if (!node) return background;
  const parentId = locate(doc, nodeId)?.parentId ?? null;
  const parent = parentId === null ? undefined : getNode(doc, parentId);
  for (const layer of [parent, node]) {
    const value = layer?.props.style.backgroundColor;
    if (value !== undefined) background = compositeOver(color(value), background);
  }
  return background;
}

/** The text-on-background ratio of a text-bearing node; null for other nodes. */
export function textContrast(doc: PageDocument, nodeId: NodeId): number | null {
  const node = getNode(doc, nodeId);
  if (!node || !isTextBearing(node)) return null;
  const background = effectiveBackground(doc, nodeId);
  return contrastRatio(compositeOver(color(textColor(node)), background), background);
}
