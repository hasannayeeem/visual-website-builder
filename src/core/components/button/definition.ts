import { z } from 'zod';
import { TEXT_LIMITS } from '../../model/limits';
import { TextStyleSchema, spacingPx } from '../../model/primitives';
import { textStyleToCss } from '../../style/styleMapping';
import { textStyleFields } from '../styleFields';
import { escapeAttr, escapeText } from '../../export/escape';
import { safeUrl } from '../../export/url';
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
  // A missing or unsafe link becomes a <span>: no link is emitted (SPEC §11.2, §11.5).
  toHtml: ({ props }, { className }) => {
    const label = escapeText(props.label);
    const href = safeUrl(props.href, 'link');
    if (href === null) return `<span class="${className}">${label}</span>`;
    const newTab = props.openInNewTab ? ' target="_blank" rel="noopener noreferrer"' : '';
    return `<a class="${className}" href="${escapeAttr(href)}"${newTab}>${label}</a>`;
  },
};
