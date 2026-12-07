import { describe, expect, it } from 'vitest';
import { HEADING_LEVELS } from '../components/heading/definition';
import { createNode } from '../model/factory';
import type { NodeOfType } from '../model/schema';
import { registry } from '../registry';

// SPEC §11.2 per-component output, approved P8-D1 (context), P8-D3 (button), P8-D4 (image).
const ctx = { className: 'c7', childrenHtml: '' };

const node = <T extends 'heading' | 'text' | 'image' | 'button' | 'section'>(
  type: T,
  props: Partial<NodeOfType<T>['props']> = {},
): NodeOfType<T> => {
  const base = createNode(type, 'n1') as NodeOfType<T>;
  return { ...base, props: { ...base.props, ...props } };
};

describe('heading.toHtml', () => {
  it.each(HEADING_LEVELS)('emits <h%i> with the generated class', (level) => {
    expect(registry.heading.toHtml(node('heading', { level, text: 'Hi' }), ctx)).toBe(
      `<h${level} class="c7">Hi</h${level}>`,
    );
  });

  it('escapes the text as a text node', () => {
    expect(registry.heading.toHtml(node('heading', { text: '<b>&"x"</b>' }), ctx)).toBe(
      '<h2 class="c7">&lt;b&gt;&amp;"x"&lt;/b&gt;</h2>',
    );
  });

  it('throws for a level outside 1–6 (a programmer error: the schema already rejects it)', () => {
    const bad = { ...node('heading'), props: { ...node('heading').props, level: 7 } };
    // @ts-expect-error -- deliberately bypasses the schema-derived type to test the guard
    expect(() => registry.heading.toHtml(bad, ctx)).toThrow('Invalid heading level 7');
  });
});

describe('text.toHtml', () => {
  it('emits <p> and turns newlines into <br> after escaping', () => {
    expect(registry.text.toHtml(node('text', { text: 'a<b\nc&d\n' }), ctx)).toBe(
      '<p class="c7">a&lt;b<br>c&amp;d<br></p>',
    );
  });
});

describe('image.toHtml', () => {
  const src = 'https://example.com/a.png';

  it('emits <img src alt loading="lazy"> with no width attribute', () => {
    expect(registry.image.toHtml(node('image', { src, alt: 'A "cat"' }), ctx)).toBe(
      '<img class="c7" src="https://example.com/a.png" alt="A &quot;cat&quot;" loading="lazy">',
    );
  });

  it('uses an empty alt when decorative, whatever the alt text', () => {
    expect(
      registry.image.toHtml(node('image', { src, alt: 'ignored', decorative: true }), ctx),
    ).toBe('<img class="c7" src="https://example.com/a.png" alt="" loading="lazy">');
  });

  it('keeps an empty alt for a non-decorative image (an inspector finding, not an exporter fix)', () => {
    expect(registry.image.toHtml(node('image', { src, alt: '' }), ctx)).toContain('alt=""');
  });

  it.each(['', '   ', 'javascript:alert(1)', 'data:image/png;base64,AAAA', '//evil.example', '#x'])(
    'omits the image when src %j is empty or unsafe',
    (unsafe) => {
      expect(registry.image.toHtml(node('image', { src: unsafe }), ctx)).toBe('');
    },
  );

  it('escapes a safe src for its attribute context', () => {
    expect(
      registry.image.toHtml(node('image', { src: 'https://e.com/a.png?x=1&y="2"' }), ctx),
    ).toContain('src="https://e.com/a.png?x=1&amp;y=&quot;2&quot;"');
  });
});

describe('button.toHtml', () => {
  it('emits <a href> for a safe link, without target or rel by default', () => {
    expect(
      registry.button.toHtml(
        node('button', { label: 'Go & see', href: 'https://e.com/?a=1&b=2' }),
        ctx,
      ),
    ).toBe('<a class="c7" href="https://e.com/?a=1&amp;b=2">Go &amp; see</a>');
  });

  it('adds target="_blank" and rel="noopener noreferrer" when it opens in a new tab', () => {
    expect(
      registry.button.toHtml(
        node('button', { label: 'Go', href: 'mailto:a@b.c', openInNewTab: true }),
        ctx,
      ),
    ).toBe('<a class="c7" href="mailto:a@b.c" target="_blank" rel="noopener noreferrer">Go</a>');
  });

  it.each(['', 'javascript:alert(1)', 'JaVaScRiPt:alert(1)', 'vbscript:x', '//evil.example'])(
    'emits a <span> with the label and no link for href %j',
    (href) => {
      expect(
        registry.button.toHtml(node('button', { label: '<i>', href, openInNewTab: true }), ctx),
      ).toBe('<span class="c7">&lt;i&gt;</span>');
    },
  );
});

describe('section.toHtml', () => {
  it('wraps the serialized children', () => {
    expect(
      registry.section.toHtml(node('section'), {
        className: 'c1',
        childrenHtml: '\n    <p>x</p>\n  ',
      }),
    ).toBe('<section class="c1">\n    <p>x</p>\n  </section>');
  });
});
