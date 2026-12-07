import { z } from 'zod';
import { BoxStyleSchema, lengthSchema, px, spacingPx } from '../../model/primitives';
import { ALIGN_ITEMS, DIRECTIONS, JUSTIFY_CONTENTS } from '../../style/cssValues';
import { boxStyleToCss, sectionLayoutToCss } from '../../style/styleMapping';
import { boxStyleFields } from '../styleFields';
import type { ComponentDefinition } from '../types';

export const SectionPropsSchema = z.strictObject({
  direction: z.enum(DIRECTIONS),
  gap: lengthSchema('gap'),
  alignItems: z.enum(ALIGN_ITEMS),
  justifyContent: z.enum(JUSTIFY_CONTENTS),
  style: BoxStyleSchema,
});
export type SectionProps = z.infer<typeof SectionPropsSchema>;

const label = (value: string): string =>
  value.charAt(0).toUpperCase() + value.slice(1).replace('-', ' ');

export const sectionDefinition: ComponentDefinition<'section', SectionProps> = {
  type: 'section',
  label: 'Section',
  isContainer: true,
  propsSchema: SectionPropsSchema,
  createDefaultProps: () => ({
    direction: 'column',
    gap: px(16),
    alignItems: 'stretch',
    justifyContent: 'start',
    style: { padding: spacingPx(24, 24, 24, 24), margin: spacingPx(0, 0, 0, 0) },
  }),
  fields: [
    {
      kind: 'select',
      key: 'direction',
      label: 'Direction',
      group: 'content',
      options: DIRECTIONS.map((value) => ({ value, label: label(value) })),
    },
    { kind: 'length', key: 'gap', label: 'Gap', group: 'content', spec: 'gap' },
    {
      kind: 'select',
      key: 'alignItems',
      label: 'Align items',
      group: 'alignment',
      options: ALIGN_ITEMS.map((value) => ({ value, label: label(value) })),
    },
    {
      kind: 'select',
      key: 'justifyContent',
      label: 'Justify content',
      group: 'alignment',
      options: JUSTIFY_CONTENTS.map((value) => ({ value, label: label(value) })),
    },
    ...boxStyleFields,
  ],
  toStyle: (props) => [...sectionLayoutToCss(props), ...boxStyleToCss(props.style)],
  toHtml: (_node, { className, childrenHtml }) =>
    `<section class="${className}">${childrenHtml}</section>`,
};
