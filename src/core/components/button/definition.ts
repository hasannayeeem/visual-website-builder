import { z } from 'zod';
import { TEXT_LIMITS } from '../../model/limits';
import { TextStyleSchema, spacingPx } from '../../model/primitives';
import { textStyleToCss } from '../../style/styleMapping';
import { textStyleFields } from '../styleFields';
import type { ComponentDefinition } from '../types';

export const ButtonPropsSchema = z.strictObject({
  label: z.string().max(TEXT_LIMITS.buttonLabel),
  // Stored as entered; URL safety is enforced at render/export time (SPEC §11.5).
  href: z.string().max(TEXT_LIMITS.url),
  openInNewTab: z.boolean(),
  style: TextStyleSchema,
});
export type ButtonProps = z.infer<typeof ButtonPropsSchema>;

export const buttonDefinition: ComponentDefinition<'button', ButtonProps> = {
  type: 'button',
  label: 'Button',
  isContainer: false,
  propsSchema: ButtonPropsSchema,
  // #ffffff on #0958d9 meets WCAG AA contrast for normal text.
  createDefaultProps: () => ({
    label: 'Button',
    href: '',
    openInNewTab: false,
    style: {
      fontWeight: 600,
      color: '#ffffff',
      backgroundColor: '#0958d9',
      padding: spacingPx(10, 20, 10, 20),
      margin: spacingPx(0, 0, 0, 0),
    },
  }),
  fields: [
    {
      kind: 'text',
      key: 'label',
      label: 'Label',
      group: 'content',
      maxLength: TEXT_LIMITS.buttonLabel,
    },
    { kind: 'url', key: 'href', label: 'Link URL', group: 'content', maxLength: TEXT_LIMITS.url },
    { kind: 'boolean', key: 'openInNewTab', label: 'Open in new tab', group: 'content' },
    ...textStyleFields,
  ],
  toStyle: (props) => textStyleToCss(props.style),
};
