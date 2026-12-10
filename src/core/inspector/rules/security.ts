import { safeUrl } from '../../export/url';
import type { Rule } from '../types';
import { isBlank, leaves } from './walk';

/** Reuses the single URL policy (SPEC §11.5, P5-D1); empty URLs are not unsafe (P9-D5). */
export const unsafeUrl: Rule = {
  id: 'security/unsafe-url',
  category: 'security',
  severity: 'error',
  check: (doc) =>
    leaves(doc).flatMap((node) => {
      const [url, kind] =
        node.type === 'button'
          ? [node.props.href, 'link' as const]
          : node.type === 'image'
            ? [node.props.src, 'image' as const]
            : [null, null];
      if (url === null || kind === null || isBlank(url) || safeUrl(url, kind) !== null) return [];
      return [
        {
          ruleId: 'security/unsafe-url',
          category: 'security',
          severity: 'error',
          message: `Unsafe ${kind} URL; it is removed from the export`,
          help:
            kind === 'link'
              ? 'Use an http, https, mailto or tel link, or a relative one.'
              : 'Use an http or https image URL, or a relative one.',
          nodeId: node.id,
        },
      ];
    }),
};
