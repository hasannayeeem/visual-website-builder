import { z } from 'zod';
import {
  COLOR_PATTERN,
  FONT_FAMILIES,
  FONT_WEIGHTS,
  LENGTH_SPECS,
  LINE_HEIGHT_RANGE,
  TEXT_ALIGNS,
  serializeLength,
  type LengthSpecName,
  type LengthUnit,
} from '../style/cssValues';

/**
 * Length schema for one field kind. Units and ranges come from LENGTH_SPECS, and the
 * range check reuses the serializer so schema and CSS output share one rule (SPEC §3.1).
 */
export function lengthSchema(specName: LengthSpecName) {
  const units = Object.keys(LENGTH_SPECS[specName]) as [LengthUnit, ...LengthUnit[]];
  return z
    .strictObject({ value: z.number(), unit: z.enum(units) })
    .refine((length) => serializeLength(length, specName) !== null, {
      message: `Value is out of range for ${specName}`,
      path: ['value'],
    });
}

export type Length = { value: number; unit: LengthUnit };

export const ColorSchema = z
  .string()
  .regex(COLOR_PATTERN, 'Expected a hex color (#rgb, #rrggbb or #rrggbbaa)');
export type Color = z.infer<typeof ColorSchema>;

const spacingLength = lengthSchema('spacing');

export const SpacingSchema = z.strictObject({
  top: spacingLength,
  right: spacingLength,
  bottom: spacingLength,
  left: spacingLength,
});
export type Spacing = z.infer<typeof SpacingSchema>;

export const TextStyleSchema = z.strictObject({
  fontFamily: z.enum(FONT_FAMILIES).optional(),
  fontSize: lengthSchema('fontSize').optional(),
  fontWeight: z.literal(FONT_WEIGHTS).optional(),
  lineHeight: z.number().min(LINE_HEIGHT_RANGE[0]).max(LINE_HEIGHT_RANGE[1]).optional(),
  textAlign: z.enum(TEXT_ALIGNS).optional(),
  color: ColorSchema.optional(),
  backgroundColor: ColorSchema.optional(),
  padding: SpacingSchema,
  margin: SpacingSchema,
});
export type TextStyle = z.infer<typeof TextStyleSchema>;

export const BoxStyleSchema = z.strictObject({
  backgroundColor: ColorSchema.optional(),
  padding: SpacingSchema,
  margin: SpacingSchema,
});
export type BoxStyle = z.infer<typeof BoxStyleSchema>;

export const px = (value: number): Length => ({ value, unit: 'px' });

export const spacingPx = (top: number, right: number, bottom: number, left: number): Spacing => ({
  top: px(top),
  right: px(right),
  bottom: px(bottom),
  left: px(left),
});
