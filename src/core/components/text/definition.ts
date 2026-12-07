import { z } from 'zod';
import { TEXT_LIMITS } from '../../model/limits';
import { TextStyleSchema, spacingPx } from '../../model/primitives';
import { textStyleToCss } from '../../style/styleMapping';
import { textStyleFields } from '../styleFields';
import { escapeText } from '../../export/escape';
import type { ComponentDefinition } from '../types';

export const TextPropsSchema = z.strictObject({
  text: z.string().max(TEXT_LIMITS.bodyText),
  style: TextStyleSchema,
});
export type TextProps = z.infer<typeof TextPropsSchema>;

export const textDefinition: ComponentDefinition<'text', TextProps> = {
  type: 'text',
  label: 'Text',
  isContainer: false,
  propsSchema: TextPropsSchema,
  createDefaultProps: () => ({
    text: 'Text',
    style: { lineHeight: 1.5, padding: spacingPx(0, 0, 0, 0), margin: spacingPx(0, 0, 12, 0) },
  }),
  fields: [
    {
      kind: 'textarea',
      key: 'text',
      label: 'Text',
      group: 'content',
      maxLength: TEXT_LIMITS.bodyText,
    },
    ...textStyleFields,
  ],
  toStyle: (props) => textStyleToCss(props.style),
  // Newlines become <br> after escaping, as on the canvas (SPEC §11.2).
  toHtml: ({ props }, { className }) =>
    `<p class="${className}">${props.text.split('\n').map(escapeText).join('<br>')}</p>`,
};
