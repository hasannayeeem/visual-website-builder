import type { Rule } from '../types';
import { charLength, isBlank, leaves } from './walk';

export const TITLE_MAX = 60;
export const DESCRIPTION_MAX = 160;

export const title: Rule = {
  id: 'seo/title',
  category: 'seo',
  severity: 'error',
  check: ({ page }) => {
    if (isBlank(page.title)) {
      return [
        {
          ruleId: 'seo/title',
          category: 'seo',
          severity: 'error',
          message: 'Page title is empty',
          help: 'Set a page title: it is shown in search results and browser tabs.',
          nodeId: null,
        },
      ];
    }
    return charLength(page.title) > TITLE_MAX
      ? [
          {
            ruleId: 'seo/title',
            category: 'seo',
            severity: 'warning',
            message: `Page title is longer than ${TITLE_MAX} characters`,
            help: 'Search results may cut off long titles.',
            nodeId: null,
          },
        ]
      : [];
  },
};

export const description: Rule = {
  id: 'seo/description',
  category: 'seo',
  severity: 'warning',
  check: ({ page }) => {
    const empty = isBlank(page.description);
    if (!empty && charLength(page.description) <= DESCRIPTION_MAX) return [];
    return [
      {
        ruleId: 'seo/description',
        category: 'seo',
        severity: 'warning',
        message: empty
          ? 'Page description is empty'
          : `Page description is longer than ${DESCRIPTION_MAX} characters`,
        help: 'Search results often show the description under the title.',
        nodeId: null,
      },
    ];
  },
};

export const h1Count: Rule = {
  id: 'seo/h1-count',
  category: 'seo',
  severity: 'warning',
  check: (doc) => {
    const count = leaves(doc).filter((n) => n.type === 'heading' && n.props.level === 1).length;
    if (count === 1) return [];
    return [
      {
        ruleId: 'seo/h1-count',
        category: 'seo',
        severity: 'warning',
        message: count === 0 ? 'Page has no h1 heading' : `Page has ${count} h1 headings; use one`,
        help: 'Use exactly one level-1 heading for the main topic of the page.',
        nodeId: null,
      },
    ];
  },
};
