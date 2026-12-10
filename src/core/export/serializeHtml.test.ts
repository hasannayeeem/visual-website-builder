import { describe, expect, it } from 'vitest';
import { buildDoc } from '../model/__fixtures__/builders';
import { createDefaultPageSettings, createNode } from '../model/factory';
import { px, spacingPx } from '../model/primitives';
import { PageDocumentSchema, type Node, type PageDocument } from '../model/schema';
import { propsToStyle } from '../style/propsToStyle';
import type { CssDeclarations } from '../style/styleMapping';
import { baseStylesheet } from './baseStylesheet';
import { BUTTON_BASE_CSS, PAGE_DEFAULTS } from './pageDefaults';
import { serializeHtml } from './serializeHtml';

const SAFE = 'https://example.com/a.png';

/** Every component, with every style field set (validated, so the fixture is a real document). */
function fullDocument(): PageDocument {
  const textStyle = {
    fontFamily: 'serif',
    fontSize: { value: 1.25, unit: 'rem' },
    fontWeight: 700,
    lineHeight: 1.4,
    textAlign: 'center',
    color: '#112233',
    backgroundColor: '#FFEEDD',
    padding: spacingPx(1, 2, 3, 4),
    margin: spacingPx(5, 6, 7, 8),
  } as const;
  const boxStyle = {
    backgroundColor: '#abc',
    padding: spacingPx(9, 9, 9, 9),
    margin: spacingPx(0, 0, 0, 0),
  };
  const node = (type: Node['type'], id: string, props: object): Node => {
    const base = createNode(type, id);
    return { ...base, props: { ...base.props, ...props } } as Node;
  };
  const doc = {
    page: { title: 'Full', description: 'All fields', lang: 'en-GB' },
    rootIds: ['s1', 's2'],
    nodes: {
      s1: {
        ...node('section', 's1', {
          direction: 'row',
          gap: px(10),
          alignItems: 'center',
          justifyContent: 'space-between',
          style: boxStyle,
        }),
        children: ['h', 't', 'i', 'b'],
      },
      h: node('heading', 'h', { text: 'Title', level: 1, style: textStyle }),
      t: node('text', 't', { text: 'Body', style: textStyle }),
      i: node('image', 'i', {
        src: SAFE,
        alt: 'Alt',
        width: { value: 50, unit: '%' },
        style: boxStyle,
      }),
      b: node('button', 'b', { label: 'Go', href: 'https://e.com', style: textStyle }),
      s2: { ...node('section', 's2', {}), children: [] },
    },
  };
  return PageDocumentSchema.parse(doc);
}

/** `.cN { a: b; c: d; }` → declarations, keyed by class name. */
function rulesByClass(html: string): Map<string, CssDeclarations> {
  const rules = new Map<string, CssDeclarations>();
  for (const match of html.matchAll(/^\s*\.(c\d+) \{ (.*) \}$/gm)) {
    const body = match[2] ?? '';
    const declarations = body
      .split('; ')
      .map((part) => part.replace(/;$/, ''))
      .map((part): [string, string] => {
        const colon = part.indexOf(': ');
        return [part.slice(0, colon), part.slice(colon + 2)];
      });
    rules.set(match[1] ?? '', declarations);
  }
  return rules;
}

describe('serializeHtml: document structure (SPEC §11.2)', () => {
  const doc = buildDoc([{ id: 's1', children: [{ id: 'h1', type: 'heading' }] }]);
  const html = serializeHtml(doc);
  const lines = html.split('\n');

  it('starts with the doctype, html lang and charset first in head', () => {
    expect(lines.slice(0, 4)).toEqual([
      '<!doctype html>',
      '<html lang="en">',
      '<head>',
      '  <meta charset="utf-8">',
    ]);
    expect(html).toContain(
      '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    );
    expect(html.endsWith('</html>\n')).toBe(true);
    expect(html).not.toContain('\r');
  });

  it('writes the page title and description from page settings', () => {
    const custom = { ...doc, page: { title: 'My page', description: 'About it', lang: 'fr-CA' } };
    const out = serializeHtml(custom);
    expect(out).toContain('<html lang="fr-CA">');
    expect(out).toContain('  <title>My page</title>');
    expect(out).toContain('  <meta name="description" content="About it">');
  });

  it('always emits title and description, even when empty (P8-D5)', () => {
    const empty = { ...doc, page: { ...createDefaultPageSettings(), title: '', description: '' } };
    const out = serializeHtml(empty);
    expect(out).toContain('  <title></title>');
    expect(out).toContain('  <meta name="description" content="">');
  });

  it('has exactly one <style>: base stylesheet, page defaults, then one rule per node', () => {
    expect(html.match(/<style>/g)).toHaveLength(1);
    expect(html.match(/<\/style>/g)).toHaveLength(1);
    const style = html.slice(html.indexOf('<style>'), html.indexOf('</style>'));
    const base = style.indexOf(baseStylesheet('body').split('\n')[0] ?? '?');
    const defaults = style.indexOf('body { margin: 0;');
    const first = style.indexOf('.c1 {');
    expect(base).toBeGreaterThan(0);
    expect(defaults).toBeGreaterThan(base);
    expect(first).toBeGreaterThan(defaults);
    for (const line of baseStylesheet('body').split('\n')) expect(style).toContain(line);
    expect(style).toContain(
      `body { ${PAGE_DEFAULTS.map(([property, value]) => `${property}: ${value};`).join(' ')} }`,
    );
  });

  it('uses generated class names in traversal order, never node IDs or text', () => {
    expect(html).toContain('    <section class="c1">');
    expect(html).toContain('      <h2 class="c2">Heading</h2>');
    expect(html).not.toContain('s1');
    expect(html).not.toContain('h1"');
  });

  it('emits no <script>, no style attributes and no inline event handlers', () => {
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/\sstyle=/i);
    expect(html).not.toMatch(/\son[a-z]+=/i);
  });

  it('serializes an empty page as an empty <main></main>', () => {
    const out = serializeHtml({ page: createDefaultPageSettings(), rootIds: [], nodes: {} });
    expect(out).toContain('<body>\n  <main></main>\n</body>');
    expect(out.match(/^\s*\.c\d+ \{/gm)).toBeNull();
  });

  it('omits an image with an unsafe src together with its CSS rule; numbering stays contiguous', () => {
    const d = buildDoc([
      {
        id: 's1',
        children: [
          { id: 'i1', type: 'image' },
          { id: 't1', type: 'text' },
        ],
      },
    ]);
    const out = serializeHtml(d); // the default image src is empty
    expect(out).not.toContain('<img');
    expect(out).toContain('<p class="c2">Text</p>');
    expect([...rulesByClass(out).keys()]).toEqual(['c1', 'c2']);
  });

  it('indents nested elements and leaves an empty Section closed on one line', () => {
    const d = buildDoc([{ id: 's1', children: [{ id: 't1', type: 'text' }] }, { id: 's2' }]);
    const out = serializeHtml(d);
    expect(out).toContain(
      '  <main>\n    <section class="c1">\n      <p class="c2">Text</p>\n    </section>\n    <section class="c3"></section>\n  </main>',
    );
  });
});

describe('serializeHtml: determinism (P8-D7)', () => {
  it('gives byte-identical output for repeated runs and for a deep copy', () => {
    const doc = fullDocument();
    const first = serializeHtml(doc);
    expect(serializeHtml(doc)).toBe(first);
    expect(serializeHtml(structuredClone(doc))).toBe(first);
  });
});

describe('serializeHtml: canvas/export parity (SPEC §4.4, P8-D3)', () => {
  it('each class rule holds exactly the propsToStyle declarations, in order', () => {
    const doc = fullDocument();
    const rules = rulesByClass(serializeHtml(doc));
    const order = ['s1', 'h', 't', 'i', 'b', 's2'];
    expect([...rules.keys()]).toEqual(order.map((_, index) => `c${index + 1}`));
    order.forEach((id, index) => {
      const node = doc.nodes[id];
      if (!node) throw new Error(`missing ${id}`);
      const expected =
        node.type === 'button' ? [...BUTTON_BASE_CSS, ...propsToStyle(node)] : propsToStyle(node);
      expect(rules.get(`c${index + 1}`)).toEqual(expected);
    });
  });
});

describe('serializeHtml: golden output (P8-D7, reviewed by hand)', () => {
  it('matches the reviewed output for a small page, byte for byte', () => {
    const doc = buildDoc([
      {
        id: 's1',
        children: [
          { id: 'h1', type: 'heading' },
          { id: 't1', type: 'text' },
          { id: 'b1', type: 'button' },
        ],
      },
    ]);
    const page = { ...doc.page, title: 'A & B <Page>', description: 'Say "hi"' };
    const expected = [
      '<!doctype html>',
      '<html lang="en">',
      '<head>',
      '  <meta charset="utf-8">',
      '  <meta name="viewport" content="width=device-width, initial-scale=1">',
      '  <title>A &amp; B &lt;Page&gt;</title>',
      '  <meta name="description" content="Say &quot;hi&quot;">',
      '  <style>',
      '    :where(body, body *) { box-sizing: border-box; }',
      '    :where(body, body *)::before, :where(body, body *)::after { box-sizing: border-box; }',
      '    :where(body h1, body h2, body h3, body h4, body h5, body h6, body p, body figure) { margin: 0; }',
      '    :where(body img) { max-width: 100%; height: auto; }',
      '    :where(body h1, body h2, body h3, body h4, body h5, body h6, body p) { overflow-wrap: break-word; }',
      '    :where(body h1) { font-size: 2em; }',
      '    :where(body h2) { font-size: 1.5em; }',
      '    :where(body h3) { font-size: 1.17em; }',
      '    :where(body h4) { font-size: 1em; }',
      '    :where(body h5) { font-size: 0.83em; }',
      '    :where(body h6) { font-size: 0.67em; }',
      '    body { margin: 0; background-color: #ffffff; color: #000000e0; font-family: system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif; font-size: 14px; line-height: normal; }',
      '    .c1 { display: flex; flex-direction: column; gap: 16px; align-items: stretch; justify-content: flex-start; padding: 24px 24px 24px 24px; margin: 0px 0px 0px 0px; }',
      '    .c2 { padding: 0px 0px 0px 0px; margin: 0px 0px 12px 0px; }',
      '    .c3 { line-height: 1.5; padding: 0px 0px 0px 0px; margin: 0px 0px 12px 0px; }',
      '    .c4 { display: inline-block; width: fit-content; height: fit-content; text-decoration: none; color: inherit; font-weight: 600; color: #ffffff; background-color: #0958d9; padding: 10px 20px 10px 20px; margin: 0px 0px 0px 0px; }',
      '  </style>',
      '</head>',
      '<body>',
      '  <main>',
      '    <section class="c1">',
      '      <h2 class="c2">Heading</h2>',
      '      <p class="c3">Text</p>',
      '      <span class="c4">Button</span>',
      '    </section>',
      '  </main>',
      '</body>',
      '</html>',
      '',
    ].join('\n');
    expect(serializeHtml({ ...doc, page })).toBe(expected);
  });
});
