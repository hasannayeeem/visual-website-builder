import { fontFamily, fontSizePx, isTextBearing } from '../rendering';
import type { Rule } from '../types';
import { isBlank, leaves, sections } from './walk';

export const MIN_FONT_SIZE_PX = 12;
export const MAX_FONT_FAMILIES = 2;

/** At most 2 decimals, without trailing zeros: 11.2, 11.62, 11. */
const formatPx = (value: number): string => String(Math.round(value * 100) / 100);

export const buttonNoLink: Rule = {
  id: 'design/button-no-link',
  category: 'design',
  severity: 'warning',
  check: (doc) =>
    leaves(doc).flatMap((node) =>
      node.type === 'button' && isBlank(node.props.href)
        ? [
            {
              ruleId: 'design/button-no-link',
              category: 'design',
              severity: 'warning',
              message: 'Button has no link; it exports as plain text',
              help: 'Add a link URL, or use Text instead of a Button.',
              nodeId: node.id,
            },
          ]
        : [],
    ),
};

export const minFontSize: Rule = {
  id: 'design/min-font-size',
  category: 'design',
  severity: 'warning',
  check: (doc) =>
    leaves(doc).flatMap((node) => {
      if (!isTextBearing(node)) return [];
      const size = fontSizePx(node);
      return size < MIN_FONT_SIZE_PX
        ? [
            {
              ruleId: 'design/min-font-size',
              category: 'design',
              severity: 'warning',
              message: `Font size ${formatPx(size)}px is below ${MIN_FONT_SIZE_PX}px`,
              help: 'Small text is hard to read; use at least 12px.',
              nodeId: node.id,
            },
          ]
        : [];
    }),
};

export const emptySection: Rule = {
  id: 'design/empty-section',
  category: 'design',
  severity: 'info',
  check: (doc) =>
    sections(doc).flatMap((section) =>
      section.children.length === 0
        ? [
            {
              ruleId: 'design/empty-section',
              category: 'design',
              severity: 'info',
              message: 'Section is empty',
              help: 'Add content to the section, or delete it.',
              nodeId: section.id,
            },
          ]
        : [],
    ),
};

export const fontFamilyCount: Rule = {
  id: 'design/font-family-count',
  category: 'design',
  severity: 'info',
  check: (doc) => {
    const families = new Set(leaves(doc).filter(isTextBearing).map(fontFamily));
    return families.size > MAX_FONT_FAMILIES
      ? [
          {
            ruleId: 'design/font-family-count',
            category: 'design',
            severity: 'info',
            message: `Page uses ${families.size} font families; use at most ${MAX_FONT_FAMILIES}`,
            help: 'A page reads more calmly with one or two font families.',
            nodeId: null,
          },
        ]
      : [];
  },
};
