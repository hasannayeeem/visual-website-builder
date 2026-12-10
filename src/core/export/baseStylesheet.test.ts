import { describe, expect, it } from 'vitest';
import { HEADING_FONT_SIZES_EM, baseStylesheet } from './baseStylesheet';

/** Splits "selector { declarations }" rules (the output has no nested blocks). */
function rules(css: string): { selector: string; body: string }[] {
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((match) => ({
    selector: (match[1] ?? '').trim(),
    body: (match[2] ?? '').trim(),
  }));
}

/**
 * True when the whole selector is one :where(...) group with nothing outside it. The only
 * allowed suffix is a pseudo-element, which CSS forbids inside :where() (it would be dropped).
 */
function isWholeWhere(selector: string): boolean {
  return selector
    .split(/,(?![^()]*\))/)
    .every((part) => isOneWhere(part.trim().replace(/::(before|after)$/, '')));
}

function isOneWhere(selector: string): boolean {
  if (!selector.startsWith(':where(') || !selector.endsWith(')')) return false;
  let depth = 0;
  for (let i = 0; i < selector.length; i += 1) {
    if (selector[i] === '(') depth += 1;
    if (selector[i] === ')') {
      depth -= 1;
      // The first :where( closes only at the very end.
      if (depth === 0 && i !== selector.length - 1) return false;
    }
  }
  return depth === 0;
}

describe('baseStylesheet (SPEC §10.3, approved P7-D3; shared with the P8 export)', () => {
  describe.each(['.aiwb-canvas', '.page-root', 'body'])('scope %s', (scope) => {
    const css = baseStylesheet(scope);
    const parsed = rules(css);

    it('wraps every complete selector in a single :where() (zero specificity)', () => {
      expect(parsed.length).toBeGreaterThan(0);
      for (const rule of parsed) expect(isWholeWhere(rule.selector), rule.selector).toBe(true);
    });

    it('pins the four contract rules, all scoped', () => {
      expect(parsed.map((rule) => rule.body)).toEqual([
        'box-sizing: border-box;',
        'box-sizing: border-box;',
        'margin: 0;',
        'max-width: 100%; height: auto;',
        'overflow-wrap: break-word;',
        // Explicit heading sizes (P9, human decision 2026-12-10), one rule per level.
        'font-size: 2em;',
        'font-size: 1.5em;',
        'font-size: 1.17em;',
        'font-size: 1em;',
        'font-size: 0.83em;',
        'font-size: 0.67em;',
      ]);
      expect(parsed[0]?.selector).toBe(`:where(${scope}, ${scope} *)`);
      // Pseudo-elements cannot sit inside :where(); specificity (0,0,1) still loses to any class.
      expect(parsed[1]?.selector).toBe(
        `:where(${scope}, ${scope} *)::before, :where(${scope}, ${scope} *)::after`,
      );
      const headings = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'].map((h) => `${scope} ${h}`);
      expect(parsed[2]?.selector).toBe(
        `:where(${[...headings, `${scope} p`, `${scope} figure`].join(', ')})`,
      );
      expect(parsed[3]?.selector).toBe(`:where(${scope} img)`);
      // Not on the scope itself: it must not be inherited by editor chrome (P7-D3 rule 4).
      expect(parsed[4]?.selector).toBe(`:where(${[...headings, `${scope} p`].join(', ')})`);
      headings.forEach((heading, index) => {
        expect(parsed[5 + index]?.selector).toBe(`:where(${heading})`);
      });
    });

    it('sizes every heading level explicitly, from HEADING_FONT_SIZES_EM (P9)', () => {
      // Without these, a legacy UA rule ("h1 inside <section> is 1.5em", still in our frozen
      // WebKit) made an h1 render at 21px in WebKit and 28px elsewhere.
      for (const level of [1, 2, 3, 4, 5, 6] as const) {
        expect(css).toContain(
          `:where(${scope} h${level}) { font-size: ${HEADING_FONT_SIZES_EM[level]}em; }`,
        );
      }
      expect(HEADING_FONT_SIZES_EM).toEqual({ 1: 2, 2: 1.5, 3: 1.17, 4: 1, 5: 0.83, 6: 0.67 });
    });

    it('is deterministic and safe to embed in <style>', () => {
      expect(baseStylesheet(scope)).toBe(css);
      expect(css).not.toMatch(/[<>]/);
      expect(css).not.toContain('!important');
      expect(css).not.toContain('@media');
    });
  });

  it.each([
    '',
    '.a .b',
    '.a,.b',
    '#id',
    '[x]',
    'div',
    '.A',
    '.a{',
    '<style',
    '.a>b',
    'body p',
    ' .a',
  ])('rejects scope %j (programmer error)', (scope) => {
    expect(() => baseStylesheet(scope)).toThrow(/scope/);
  });
});
