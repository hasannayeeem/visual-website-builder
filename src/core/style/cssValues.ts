/**
 * Single source of truth for every CSS value the builder can emit (SPEC §11.3).
 *
 * The same tables feed the Zod schemas (model/primitives.ts), the property-panel
 * metadata (components/*) and the serializers below, so validation, UI limits and
 * output cannot disagree. Serializers accept `unknown` and re-validate: a `null`
 * result means "drop this declaration" (defense in depth on top of the schemas).
 */

export type LengthUnit = 'px' | 'rem' | '%';
export type LengthRange = readonly [min: number, max: number];
export type LengthSpec = Readonly<Partial<Record<LengthUnit, LengthRange>>>;

/** Allowed units and inclusive ranges per length field (SPEC §4.3). */
export const LENGTH_SPECS = {
  fontSize: { px: [8, 160], rem: [0.5, 10] },
  spacing: { px: [0, 400], rem: [0, 25] },
  gap: { px: [0, 200] },
  imageWidth: { px: [16, 2000], '%': [1, 100] },
} as const satisfies Record<string, LengthSpec>;

export type LengthSpecName = keyof typeof LENGTH_SPECS;

export const FONT_FAMILIES = ['system', 'serif', 'mono', 'humanist', 'geometric'] as const;
export type FontFamily = (typeof FONT_FAMILIES)[number];

/** Fixed font stacks: user input never reaches the font-family declaration. */
export const FONT_STACKS: Readonly<Record<FontFamily, string>> = {
  system: 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  serif: 'Georgia, "Times New Roman", Times, serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace',
  humanist: 'Seravek, "Gill Sans Nova", Ubuntu, Calibri, "DejaVu Sans", sans-serif',
  geometric: 'Avenir, Montserrat, Corbel, "URW Gothic", sans-serif',
};

export const FONT_WEIGHTS = [400, 500, 600, 700] as const;
export type FontWeight = (typeof FONT_WEIGHTS)[number];

export const TEXT_ALIGNS = ['left', 'center', 'right', 'justify'] as const;
export type TextAlign = (typeof TEXT_ALIGNS)[number];

export const ALIGN_ITEMS = ['start', 'center', 'end', 'stretch'] as const;
export type AlignItems = (typeof ALIGN_ITEMS)[number];

export const JUSTIFY_CONTENTS = ['start', 'center', 'end', 'space-between'] as const;
export type JustifyContent = (typeof JUSTIFY_CONTENTS)[number];

export const DIRECTIONS = ['column', 'row'] as const;
export type Direction = (typeof DIRECTIONS)[number];

export const LINE_HEIGHT_RANGE: LengthRange = [1, 3];

/** Hex colors only: #rgb, #rrggbb, #rrggbbaa. */
export const COLOR_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

const FLEX_KEYWORDS: Readonly<Record<AlignItems | JustifyContent, string>> = {
  start: 'flex-start',
  end: 'flex-end',
  center: 'center',
  stretch: 'stretch',
  'space-between': 'space-between',
};

const isOneOf = <T extends string | number>(list: readonly T[], value: unknown): value is T =>
  (list as readonly unknown[]).includes(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);

const inRange = (value: number, [min, max]: LengthRange): boolean => value >= min && value <= max;

/** Rounds to 3 decimals and normalizes -0 so output is deterministic. */
const formatNumber = (value: number): string => {
  const rounded = Math.round(value * 1000) / 1000;
  return String(Object.is(rounded, -0) ? 0 : rounded);
};

export function serializeColor(value: unknown): string | null {
  return typeof value === 'string' && COLOR_PATTERN.test(value) ? value.toLowerCase() : null;
}

/** Returns the range for `unit` under `specName`, or undefined if the unit is not allowed. */
export function lengthRange(specName: LengthSpecName, unit: unknown): LengthRange | undefined {
  const spec: LengthSpec = LENGTH_SPECS[specName];
  return typeof unit === 'string' && Object.hasOwn(spec, unit)
    ? spec[unit as LengthUnit]
    : undefined;
}

export function serializeLength(value: unknown, specName: LengthSpecName): string | null {
  if (typeof value !== 'object' || value === null) return null;
  const { value: amount, unit } = value as { value?: unknown; unit?: unknown };
  const range = lengthRange(specName, unit);
  if (!range || !isFiniteNumber(amount) || !inRange(amount, range)) return null;
  return `${formatNumber(amount)}${unit as LengthUnit}`;
}

export function serializeFontFamily(value: unknown): string | null {
  return isOneOf(FONT_FAMILIES, value) ? FONT_STACKS[value] : null;
}

export function serializeFontWeight(value: unknown): string | null {
  return isOneOf(FONT_WEIGHTS, value) ? String(value) : null;
}

export function serializeTextAlign(value: unknown): string | null {
  return isOneOf(TEXT_ALIGNS, value) ? value : null;
}

export function serializeAlignItems(value: unknown): string | null {
  return isOneOf(ALIGN_ITEMS, value) ? FLEX_KEYWORDS[value] : null;
}

export function serializeJustifyContent(value: unknown): string | null {
  return isOneOf(JUSTIFY_CONTENTS, value) ? FLEX_KEYWORDS[value] : null;
}

export function serializeDirection(value: unknown): string | null {
  return isOneOf(DIRECTIONS, value) ? value : null;
}

export function serializeLineHeight(value: unknown): string | null {
  return isFiniteNumber(value) && inRange(value, LINE_HEIGHT_RANGE) ? formatNumber(value) : null;
}
