import { z } from 'zod';
import { TEXT_LIMITS } from '../../model/limits';
import { BoxStyleSchema, lengthSchema, spacingPx } from '../../model/primitives';
import { boxStyleToCss, imageWidthToCss } from '../../style/styleMapping';
import { boxStyleFields } from '../styleFields';
import { escapeAttr } from '../../export/escape';
import { safeUrl } from '../../export/url';
import type { ComponentDefinition } from '../types';

export const ImagePropsSchema = z.strictObject({
  // Stored as entered; URL safety is enforced at render/export time (SPEC §11.5).
  src: z.string().max(TEXT_LIMITS.url),
  alt: z.string().max(TEXT_LIMITS.alt),
  decorative: z.boolean(),
  width: lengthSchema('imageWidth'),
  style: BoxStyleSchema,
});
export type ImageProps = z.infer<typeof ImagePropsSchema>;

export const imageDefinition: ComponentDefinition<'image', ImageProps> = {
  type: 'image',
  label: 'Image',
  isContainer: false,
  propsSchema: ImagePropsSchema,
  createDefaultProps: () => ({
    src: '',
    alt: '',
    decorative: false,
    width: { value: 100, unit: '%' },
    style: { padding: spacingPx(0, 0, 0, 0), margin: spacingPx(0, 0, 0, 0) },
  }),
  fields: [
    { kind: 'url', key: 'src', label: 'Image URL', group: 'content', maxLength: TEXT_LIMITS.url },
    { kind: 'text', key: 'alt', label: 'Alt text', group: 'content', maxLength: TEXT_LIMITS.alt },
    { kind: 'boolean', key: 'decorative', label: 'Decorative image', group: 'content' },
    { kind: 'length', key: 'width', label: 'Width', group: 'content', spec: 'imageWidth' },
    ...boxStyleFields,
  ],
  toStyle: (props) => [...imageWidthToCss(props.width), ...boxStyleToCss(props.style)],
  // No width attribute: the width is in the class rule and may be a percentage (P8-D4). An empty
  // or unsafe src omits the image (SPEC §11.5).
  toHtml: ({ props }, { className }) => {
    const src = safeUrl(props.src, 'image');
    if (src === null) return '';
    const alt = props.decorative ? '' : escapeAttr(props.alt);
    return `<img class="${className}" src="${escapeAttr(src)}" alt="${alt}" loading="lazy">`;
  },
};
