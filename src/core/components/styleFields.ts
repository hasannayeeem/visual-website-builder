import {
  FONT_FAMILIES,
  FONT_WEIGHTS,
  LINE_HEIGHT_RANGE,
  TEXT_ALIGNS,
  type FontFamily,
  type FontWeight,
  type TextAlign,
} from '../style/cssValues';
import type { PropertyField } from './types';

const FONT_FAMILY_LABELS: Record<FontFamily, string> = {
  system: 'System',
  serif: 'Serif',
  mono: 'Monospace',
  humanist: 'Humanist',
  geometric: 'Geometric',
};

const FONT_WEIGHT_LABELS: Record<FontWeight, string> = {
  400: 'Regular',
  500: 'Medium',
  600: 'Semibold',
  700: 'Bold',
};

const TEXT_ALIGN_LABELS: Record<TextAlign, string> = {
  left: 'Left',
  center: 'Center',
  right: 'Right',
  justify: 'Justify',
};

const spacingFields: readonly PropertyField[] = [
  { kind: 'spacing', key: 'style.padding', label: 'Padding', group: 'spacing', spec: 'spacing' },
  { kind: 'spacing', key: 'style.margin', label: 'Margin', group: 'spacing', spec: 'spacing' },
];

const backgroundField: PropertyField = {
  kind: 'color',
  key: 'style.backgroundColor',
  label: 'Background',
  group: 'color',
  optional: true,
};

/** Typography, color, alignment and spacing fields for TextStyle-based components. */
export const textStyleFields: readonly PropertyField[] = [
  {
    kind: 'select',
    key: 'style.fontFamily',
    label: 'Font family',
    group: 'typography',
    optional: true,
    options: FONT_FAMILIES.map((value) => ({ value, label: FONT_FAMILY_LABELS[value] })),
  },
  {
    kind: 'length',
    key: 'style.fontSize',
    label: 'Font size',
    group: 'typography',
    optional: true,
    spec: 'fontSize',
  },
  {
    kind: 'select',
    key: 'style.fontWeight',
    label: 'Font weight',
    group: 'typography',
    optional: true,
    options: FONT_WEIGHTS.map((value) => ({ value, label: FONT_WEIGHT_LABELS[value] })),
  },
  {
    kind: 'number',
    key: 'style.lineHeight',
    label: 'Line height',
    group: 'typography',
    optional: true,
    min: LINE_HEIGHT_RANGE[0],
    max: LINE_HEIGHT_RANGE[1],
    step: 0.1,
  },
  {
    kind: 'select',
    key: 'style.textAlign',
    label: 'Text alignment',
    group: 'alignment',
    optional: true,
    options: TEXT_ALIGNS.map((value) => ({ value, label: TEXT_ALIGN_LABELS[value] })),
  },
  { kind: 'color', key: 'style.color', label: 'Text color', group: 'color', optional: true },
  backgroundField,
  ...spacingFields,
];

/** Background and spacing fields for BoxStyle-based components. */
export const boxStyleFields: readonly PropertyField[] = [backgroundField, ...spacingFields];
