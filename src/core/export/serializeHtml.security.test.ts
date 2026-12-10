// @vitest-environment jsdom
// The jsdom environment is for DOMParser in these assertions only; the code under test stays pure.
import { describe, expect, it } from 'vitest';
import { createDefaultPageSettings, createNode } from '../model/factory';
import type { Node, PageDocument } from '../model/schema';
import { CSS_PAYLOADS, PAYLOADS } from './__fixtures__/payloads';
import { serializeHtml } from './serializeHtml';
import { safeUrl } from './url';

/** Every user-controlled field of the exported page (SPEC §11.6). */
const FIELDS = [
  'text',
  'heading',
  'title',
  'description',
  'alt',
  'label',
  'href',
  'src',
  'lang',
] as const;
type Field = (typeof FIELDS)[number];

const SAFE_SRC = 'https://example.com/a.png';
const SAFE_HREF = 'https://example.com/';

/**
 * One Section with a heading, text, image and button. Benign values everywhere except `field`.
 * Built without schema validation on purpose: `lang` is regex-checked by the schema, and the
 * exporter must still be safe if that check were ever bypassed (defense in depth, P8-D6).
 */
function docWith(field: Field, payload: string): PageDocument {
  const props = <T extends Node>(node: T, patch: object): T =>
    ({ ...node, props: { ...node.props, ...patch } }) as T;
  const value = (f: Field, benign: string) => (f === field ? payload : benign);
  const nodes: Record<string, Node> = {
    s1: { ...createNode('section', 's1'), children: ['h1', 't1', 'i1', 'b1'] } as Node,
    h1: props(createNode('heading', 'h1'), { text: value('heading', 'Heading') }),
    t1: props(createNode('text', 't1'), { text: value('text', 'Text') }),
    i1: props(createNode('image', 'i1'), { src: value('src', SAFE_SRC), alt: value('alt', 'Alt') }),
    b1: props(createNode('button', 'b1'), {
      label: value('label', 'Go'),
      href: value('href', SAFE_HREF),
      openInNewTab: true,
    }),
  };
  return {
    page: {
      ...createDefaultPageSettings(),
      title: value('title', 'Title'),
      description: value('description', 'Description'),
      lang: value('lang', 'en'),
    },
    rootIds: ['s1'],
    nodes,
  };
}

const ALLOWED_TAGS = new Set(
  [
    'html',
    'head',
    'meta',
    'title',
    'style',
    'body',
    'main',
    'section',
    'p',
    'br',
    'img',
    'a',
    'span',
  ].concat(['h1', 'h2', 'h3', 'h4', 'h5', 'h6']),
);
const ALLOWED_ATTRS = new Set([
  'lang',
  'charset',
  'name',
  'content',
  'class',
  'src',
  'alt',
  'loading',
  'href',
  'target',
  'rel',
]);
const LINK_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);
const IMAGE_PROTOCOLS = new Set(['http:', 'https:']);

/** (b) Parsed-DOM assertions: the primary structural evidence (SPEC §11.6). */
function assertDomSafe(html: string): Document {
  const dom = new DOMParser().parseFromString(html, 'text/html');
  expect(dom.querySelectorAll('script')).toHaveLength(0);
  expect(dom.querySelectorAll('style')).toHaveLength(1);
  expect(dom.querySelectorAll('[style]')).toHaveLength(0);
  for (const element of dom.querySelectorAll('*')) {
    expect(ALLOWED_TAGS, element.tagName).toContain(element.tagName.toLowerCase());
    for (const attribute of element.attributes) {
      expect(attribute.name.startsWith('on'), attribute.name).toBe(false);
      expect(ALLOWED_ATTRS, attribute.name).toContain(attribute.name);
    }
  }
  // Relative URLs resolve against a neutral base; only the resolved protocol matters.
  for (const link of dom.querySelectorAll('[href]')) {
    const protocol = new URL(link.getAttribute('href') ?? '', 'https://base.invalid/').protocol;
    expect(LINK_PROTOCOLS).toContain(protocol);
  }
  for (const image of dom.querySelectorAll('[src]')) {
    const protocol = new URL(image.getAttribute('src') ?? '', 'https://base.invalid/').protocol;
    expect(IMAGE_PROTOCOLS).toContain(protocol);
  }
  // No injected elements: at most section + h2 + p + img + (a | span), and no <br> (no newlines).
  expect(dom.querySelectorAll('main *').length).toBeLessThanOrEqual(5);
  expect(dom.querySelectorAll('br')).toHaveLength(0);
  return dom;
}

/**
 * (a) Context-aware string assertions. User text may legitimately *contain* words such as
 * "onerror=" or "javascript:" as escaped, inert text; what must never appear is executable markup.
 * Because every user `<` is escaped, every `<…>` in the output is one of our own tags, so each tag
 * is checked to contain only allowlisted, double-quoted attributes.
 */
function assertStringSafe(html: string): void {
  expect(html).not.toMatch(/<script/i);
  expect(html).not.toMatch(/(href|src)="\s*(javascript|vbscript|data):/i);
  const tags = html.match(/<[^>]*>/g) ?? [];
  expect(tags[0]).toBe('<!doctype html>');
  for (const tag of tags.slice(1)) {
    // Remove the tag name and every well-formed, double-quoted attribute; nothing may remain.
    const stripped = tag.replace(/^<\/?[a-z][a-z0-9]*/i, '').replace(/\s[a-z-]+="[^"<>]*"/g, '');
    expect(stripped, tag).toBe('>');
  }
  expect(html.match(/<\/style>/g)).toHaveLength(1);
  expect(html.match(/<\/title>/g)).toHaveLength(1);
}

/** The payload survives as inert content or is dropped by the URL policy; never as markup. */
function assertRoundTrip(dom: Document, field: Field, payload: string): void {
  const text = (selector: string) => dom.querySelector(selector)?.textContent;
  switch (field) {
    case 'text':
      return expect(text('p')).toBe(payload);
    case 'heading':
      return expect(text('h2')).toBe(payload);
    case 'title':
      return expect(text('title')).toBe(payload);
    case 'description':
      return expect(dom.querySelector('meta[name="description"]')?.getAttribute('content')).toBe(
        payload,
      );
    case 'alt':
      return expect(dom.querySelector('img')?.getAttribute('alt')).toBe(payload);
    case 'label':
      return expect(text('a')).toBe(payload);
    case 'lang':
      return expect(dom.documentElement.getAttribute('lang')).toBe(payload);
    case 'href': {
      const safe = safeUrl(payload, 'link');
      if (safe === null) {
        expect(dom.querySelector('a')).toBeNull();
        return expect(text('span')).toBe('Go');
      }
      return expect(dom.querySelector('a')?.getAttribute('href')).toBe(safe);
    }
    case 'src': {
      const safe = safeUrl(payload, 'image');
      if (safe === null) return expect(dom.querySelector('img')).toBeNull();
      return expect(dom.querySelector('img')?.getAttribute('src')).toBe(safe);
    }
  }
}

describe('export security corpus: every payload × every user-controlled field (NFR-8)', () => {
  const cases = FIELDS.flatMap((field) => PAYLOADS.map((payload) => [field, payload] as const));

  it(`covers ${PAYLOADS.length} payloads × ${FIELDS.length} fields = ${cases.length} cases`, () => {
    expect(cases).toHaveLength(PAYLOADS.length * FIELDS.length);
  });

  it.each(cases)('%s ← %j is neutralized', (field, payload) => {
    const html = serializeHtml(docWith(field, payload));
    assertStringSafe(html);
    const dom = assertDomSafe(html);
    assertRoundTrip(dom, field, payload);
  });
});

describe('export security: CSS values cannot leave their declaration (SPEC §11.3)', () => {
  type StyleKey = 'color' | 'backgroundColor' | 'fontFamily' | 'fontSize' | 'padding';
  const KEYS: readonly StyleKey[] = [
    'color',
    'backgroundColor',
    'fontFamily',
    'fontSize',
    'padding',
  ];
  const cases = KEYS.flatMap((key) => CSS_PAYLOADS.map((payload) => [key, payload] as const));

  it.each(cases)('style.%s ← %j is dropped by the serializers', (key, payload) => {
    const heading = createNode('heading', 'h1');
    const bad =
      key === 'fontSize'
        ? { value: 12, unit: payload }
        : key === 'padding'
          ? {
              top: { value: payload, unit: 'px' },
              right: { value: 0, unit: 'px' },
              bottom: { value: 0, unit: 'px' },
              left: { value: 0, unit: 'px' },
            }
          : payload;
    // Bypasses the schema on purpose: the serializers must re-validate (defense in depth).
    const node = {
      ...heading,
      props: { ...heading.props, style: { ...heading.props.style, [key]: bad } },
    } as Node;
    const doc: PageDocument = {
      page: createDefaultPageSettings(),
      rootIds: ['s1'],
      nodes: { s1: { ...createNode('section', 's1'), children: ['h1'] } as Node, h1: node },
    };
    const html = serializeHtml(doc);
    // The stylesheet's content only, between the opening and closing tags.
    const style = html.slice(html.indexOf('<style>') + '<style>'.length, html.indexOf('</style>'));
    for (const fragment of ['expression', 'url(', '<', 'display:none', 'background:url', 'alert']) {
      expect(style).not.toContain(fragment);
    }
    // The heading rule exists and holds only well-formed `property: value;` declarations.
    const rule = style.match(/\.c2 \{ (.*) \}/)?.[1] ?? '';
    for (const declaration of rule.split('; '))
      expect(declaration).toMatch(/^[a-z-]+: [^;{}<>]+;?$/);
    assertDomSafe(html);
  });
});

/**
 * The remaining style and layout keys (P8 review F4, completed in P10): every key that reaches
 * the stylesheet re-validates its value, so a payload that bypasses the schema is dropped.
 */
describe('export security: the remaining style and layout keys (P8 F4, P10)', () => {
  type Target = 'heading' | 'image' | 'section';
  const CASES: readonly (readonly [
    string,
    Target,
    (payload: string) => Record<string, unknown>,
  ])[] = [
    ['style.lineHeight', 'heading', (p) => ({ style: { lineHeight: p } })],
    ['style.fontWeight', 'heading', (p) => ({ style: { fontWeight: p } })],
    ['style.textAlign', 'heading', (p) => ({ style: { textAlign: p } })],
    ['image width (value)', 'image', (p) => ({ width: { value: p, unit: 'px' } })],
    ['image width (unit)', 'image', (p) => ({ width: { value: 50, unit: p } })],
    ['section direction', 'section', (p) => ({ direction: p })],
    ['section gap (unit)', 'section', (p) => ({ gap: { value: 8, unit: p } })],
    ['section alignItems', 'section', (p) => ({ alignItems: p })],
    ['section justifyContent', 'section', (p) => ({ justifyContent: p })],
  ];
  const cases = CASES.flatMap(([name, target, patch]) =>
    CSS_PAYLOADS.map((payload) => [name, target, patch, payload] as const),
  );

  it.each(cases)(
    '%s (%s) ← payload is dropped by the serializers',
    (_name, target, patch, payload) => {
      const merge = (node: Node, extra: Record<string, unknown>): Node => {
        const { style, ...rest } = extra as { style?: Record<string, unknown> };
        const props = node.props as Record<string, unknown> & { style: Record<string, unknown> };
        return {
          ...node,
          props: { ...props, ...rest, style: { ...props.style, ...(style ?? {}) } },
        } as Node;
      };
      const leafType = target === 'image' ? 'image' : 'heading';
      let leaf = createNode(leafType, 'n1');
      let section = { ...createNode('section', 's1'), children: ['n1'] } as Node;
      // Bypasses the schema on purpose: the serializers must re-validate (defense in depth).
      if (target === 'section') section = merge(section, patch(payload));
      else leaf = merge(leaf, patch(payload));
      // A safe src, so the image (and its width rule) is actually exported.
      if (leaf.type === 'image')
        leaf = { ...leaf, props: { ...leaf.props, src: 'https://example.com/a.png', alt: 'x' } };
      const doc: PageDocument = {
        page: createDefaultPageSettings(),
        rootIds: ['s1'],
        nodes: { s1: section, n1: leaf },
      };
      const html = serializeHtml(doc);
      const style = html.slice(
        html.indexOf('<style>') + '<style>'.length,
        html.indexOf('</style>'),
      );
      for (const fragment of [
        'expression',
        'url(',
        '<',
        'display:none',
        'background:url',
        'alert',
      ]) {
        expect(style).not.toContain(fragment);
      }
      // Every node rule holds only well-formed `property: value;` declarations.
      const rules = [...style.matchAll(/\.c\d+ \{ (.*) \}/g)];
      expect(rules.length).toBeGreaterThanOrEqual(2); // the section and its leaf are styled
      for (const [, body] of rules)
        for (const declaration of (body ?? '').split('; '))
          expect(declaration).toMatch(/^[a-z-]+: [^;{}<>]+;?$/);
      assertDomSafe(html);
    },
  );
});
