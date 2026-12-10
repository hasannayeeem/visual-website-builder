import {
  formatRatio,
  meetsContrast,
  MIN_CONTRAST_LARGE,
  MIN_CONTRAST_NORMAL,
  textContrast,
} from '../contrast';
import { fontSizePx, fontWeight, isLargeText, isTextBearing, textContent } from '../rendering';
import type { Rule } from '../types';
import { isBlank, leaves } from './walk';

export const imageAlt: Rule = {
  id: 'a11y/image-alt',
  category: 'a11y',
  severity: 'error',
  check: (doc) =>
    leaves(doc).flatMap((node) =>
      node.type === 'image' && !node.props.decorative && isBlank(node.props.alt)
        ? [
            {
              ruleId: 'a11y/image-alt',
              category: 'a11y',
              severity: 'error',
              message: 'Image missing alt text',
              help: 'Describe the image in Alt text, or mark it as decorative.',
              nodeId: node.id,
            },
          ]
        : [],
    ),
};

export const headingOrder: Rule = {
  id: 'a11y/heading-order',
  category: 'a11y',
  severity: 'warning',
  check: (doc) => {
    let previous: number | null = null;
    return leaves(doc).flatMap((node) => {
      if (node.type !== 'heading') return [];
      const level = node.props.level;
      const skipped = previous !== null && level > previous + 1;
      const from = previous;
      previous = level;
      return skipped
        ? [
            {
              ruleId: 'a11y/heading-order',
              category: 'a11y',
              severity: 'warning',
              message: `Heading level skips from h${from} to h${level}`,
              help: 'Go down one heading level at a time, so the outline stays clear.',
              nodeId: node.id,
            },
          ]
        : [];
    });
  },
};

export const colorContrast: Rule = {
  id: 'a11y/color-contrast',
  category: 'a11y',
  severity: 'error',
  check: (doc) =>
    leaves(doc).flatMap((node) => {
      if (!isTextBearing(node) || isBlank(textContent(node))) return [];
      const ratio = textContrast(doc, node.id);
      if (ratio === null) return [];
      const large = isLargeText(fontSizePx(node), fontWeight(node));
      if (meetsContrast(ratio, large)) return [];
      const required = large ? MIN_CONTRAST_LARGE : MIN_CONTRAST_NORMAL;
      return [
        {
          ruleId: 'a11y/color-contrast',
          category: 'a11y',
          severity: 'error',
          message: `Contrast ${formatRatio(ratio)}:1 is below ${required}:1`,
          help: 'Text needs at least 4.5:1 against its background, or 3:1 for large text.',
          nodeId: node.id,
        },
      ];
    }),
};

export const buttonLabel: Rule = {
  id: 'a11y/button-label',
  category: 'a11y',
  severity: 'error',
  check: (doc) =>
    leaves(doc).flatMap((node) =>
      node.type === 'button' && isBlank(node.props.label)
        ? [
            {
              ruleId: 'a11y/button-label',
              category: 'a11y',
              severity: 'error',
              message: 'Button has no label',
              help: 'Give the button a label that says what it does.',
              nodeId: node.id,
            },
          ]
        : [],
    ),
};
