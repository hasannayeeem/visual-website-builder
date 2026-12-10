import type { Rule } from '../types';
import { buttonLabel, colorContrast, headingOrder, imageAlt } from './a11y';
import { buttonNoLink, emptySection, fontFamilyCount, minFontSize } from './design';
import { unsafeUrl } from './security';
import { description, h1Count, title } from './seo';

/** The MVP rules, in SPEC §12.3 table order (which is also the issue order per node, P9-D6). */
export const RULES: readonly Rule[] = [
  imageAlt,
  headingOrder,
  colorContrast,
  buttonLabel,
  title,
  description,
  h1Count,
  unsafeUrl,
  buttonNoLink,
  minFontSize,
  emptySection,
  fontFamilyCount,
];
