import { describe, expect, it } from 'vitest';
import { MAX_URL_LENGTH, safeUrl } from './url';

describe('safeUrl (SPEC §11.5, single implementation per P5-D1)', () => {
  describe('links', () => {
    it.each([
      'https://example.com',
      'http://example.com/a?b=c#d',
      'HTTPS://EXAMPLE.COM',
      'mailto:someone@example.com',
      'tel:+1234567890',
      '#section',
      '/about',
      './about',
      '../about',
      '?q=1',
    ])('accepts %s', (url) => {
      expect(safeUrl(url, 'link')).toBe(url);
    });

    it('trims surrounding whitespace and returns the trimmed URL', () => {
      expect(safeUrl('  https://example.com  ', 'link')).toBe('https://example.com');
    });
  });

  describe('images', () => {
    it.each([
      'https://example.com/a.png',
      'http://example.com/a.png',
      '/a.png',
      './a.png',
      '../a.png',
    ])('accepts %s', (url) => {
      expect(safeUrl(url, 'image')).toBe(url);
    });

    it.each(['#frag', '?q=1', 'mailto:a@b.c', 'tel:123', 'data:image/png;base64,AAAA'])(
      'rejects %s (images allow http(s) and path-relative only)',
      (url) => {
        expect(safeUrl(url, 'image')).toBeNull();
      },
    );
  });

  describe('rejections for both kinds (SPEC §11.5, §11.6 corpus)', () => {
    it.each([
      ['empty', ''],
      ['whitespace only', '   '],
      ['javascript:', 'javascript:alert(1)'],
      ['mixed-case javascript:', 'JaVaScRiPt:alert(1)'],
      ['leading spaces then javascript:', '  javascript:alert(1)'],
      ['tab inside the scheme', 'java\tscript:alert(1)'],
      ['newline inside the scheme', 'java\nscript:alert(1)'],
      ['space inside the scheme', 'java script:alert(1)'],
      ['entity-encoded scheme', '&#106;avascript:alert(1)'],
      ['percent-encoded scheme', '%6Aavascript:alert(1)'],
      ['data:', 'data:text/html;base64,PHNjcmlwdD4='],
      ['vbscript:', 'vbscript:msgbox(1)'],
      ['file:', 'file:///etc/passwd'],
      ['protocol-relative', '//evil.example'],
      ['backslash protocol-relative', '/\\evil.example'],
      ['double backslash', '\\\\evil.example'],
      ['NUL character', 'https://exa\u0000mple.com'],
      ['DEL character', 'https://exa\u007fmple.com'],
      ['bare domain without scheme', 'example.com'],
      ['unknown scheme', 'ftp://example.com'],
    ])('rejects %s', (_label, url) => {
      expect(safeUrl(url, 'link')).toBeNull();
      expect(safeUrl(url, 'image')).toBeNull();
    });
  });

  it(`accepts exactly ${MAX_URL_LENGTH} characters and rejects one more`, () => {
    const base = 'https://example.com/';
    const exact = base + 'a'.repeat(MAX_URL_LENGTH - base.length);
    expect(exact).toHaveLength(MAX_URL_LENGTH);
    expect(safeUrl(exact, 'link')).toBe(exact);
    expect(safeUrl(`${exact}a`, 'link')).toBeNull();
  });
});
