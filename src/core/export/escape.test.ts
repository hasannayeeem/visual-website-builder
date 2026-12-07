import { describe, expect, it } from 'vitest';
import { escapeAttr, escapeText } from './escape';

describe('escapeText (SPEC §11.4: text nodes and <title>)', () => {
  it('escapes exactly & < >', () => {
    expect(escapeText('a & b < c > d')).toBe('a &amp; b &lt; c &gt; d');
    expect(escapeText('<script>alert(1)</script>')).toBe('&lt;script&gt;alert(1)&lt;/script&gt;');
  });

  it('leaves quotes, Unicode and other characters unchanged', () => {
    expect(escapeText(`"it's" ＜x＞ ‮abc​`)).toBe(`"it's" ＜x＞ ‮abc​`);
  });

  it('is not idempotent: each value must be escaped exactly once, at its output boundary', () => {
    expect(escapeText('&amp;')).toBe('&amp;amp;');
  });

  it('handles the empty string', () => {
    expect(escapeText('')).toBe('');
  });
});

describe('escapeAttr (SPEC §11.4: double-quoted attribute values)', () => {
  it('escapes exactly & < > " \'', () => {
    expect(escapeAttr(`a&b<c>d"e'f`)).toBe('a&amp;b&lt;c&gt;d&quot;e&#39;f');
  });

  it('neutralizes attribute breakouts', () => {
    expect(escapeAttr('" onmouseover="alert(1)')).toBe('&quot; onmouseover=&quot;alert(1)');
    expect(escapeAttr("' autofocus onfocus='alert(1)")).toBe(
      '&#39; autofocus onfocus=&#39;alert(1)',
    );
  });

  it('leaves Unicode and other characters unchanged', () => {
    expect(escapeAttr('héllo ＜x＞ ‮')).toBe('héllo ＜x＞ ‮');
  });

  it('is not idempotent and handles the empty string', () => {
    expect(escapeAttr('&quot;')).toBe('&amp;quot;');
    expect(escapeAttr('')).toBe('');
  });
});
