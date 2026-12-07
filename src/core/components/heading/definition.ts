import { z } from 'zod';
import { TEXT_LIMITS } from '../../model/limits';
import { TextStyleSchema, spacingPx } from '../../model/primitives';
import { textStyleToCss } from '../../style/styleMapping';
import { textStyleFields } from '../styleFields';
import { escapeText } from '../../export/escape';
import type { ComponentDefinition } from '../types';

export const HEADING_LEVELS = [1, 2, 3, 4, 5, 6] as const;

export const HeadingPropsSchema = z.strictObject({
  text: z.string().max(TEXT_LIMITS.headingText),
  level: z.literal(HEADING_LEVELS),
  style: TextStyleSchema,
});
export type HeadingProps = z.infer<typeof HeadingPropsSchema>;

export const headingDefinition: ComponentDefinition<'heading', HeadingProps> = {
  type: 'heading',
  label: 'Heading',
  isContainer: false,
  propsSchema: HeadingPropsSchema,
  // h2 by default so new pages do not create competing h1s (inspector rule seo/h1-count).
  createDefaultProps: () => ({
    text: 'Heading',
    level: 2,
    style: { padding: spacingPx(0, 0, 0, 0), margin: spacingPx(0, 0, 12, 0) },
  }),
  fields: [
    {
      kind: 'text',
      key: 'text',
      label: 'Text',
      group: 'content',
      maxLength: TEXT_LIMITS.headingText,
    },
    {
      kind: 'select',
      key: 'level',
      label: 'Level',
      group: 'content',
      options: HEADING_LEVELS.map((level) => ({ value: level, label: `Heading ${level}` })),
    },
    ...textStyleFields,
  ],
  toStyle: (props) => textStyleToCss(props.style),
  toHtml: ({ props }, { className }) => {
    // The schema already restricts the level; the tag name is never built from anything else.
    if (!HEADING_LEVELS.includes(props.level))
      throw new Error(`Invalid heading level ${props.level}`);
    return `<h${props.level} class="${className}">${escapeText(props.text)}</h${props.level}>`;
  },
};
