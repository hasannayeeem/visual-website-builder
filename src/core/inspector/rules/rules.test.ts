import { describe, expect, it } from 'vitest';
import { buildDoc, type SectionSpec } from '../../model/__fixtures__/builders';
import type { LeafType } from '../../components/types';
import type { Node, PageDocument } from '../../model/schema';
import { IssueSchema, type Finding } from '../types';
import { RULES } from './index';

/** Each rule in SPEC §12.3, with positive, negative and boundary cases. */

const rule = (id: string) => {
  const found = RULES.find((r) => r.id === id);
  if (!found) throw new Error(`no rule ${id}`);
  return found;
};

/** A document from an outline, with per-node prop overrides merged into the defaults. */
function doc(
  sections: ReadonlyArray<{
    id: string;
    style?: Record<string, unknown>;
    children?: ReadonlyArray<{ id: string; type: LeafType; props?: Record<string, unknown> }>;
  }>,
  page: Partial<PageDocument['page']> = {},
): PageDocument {
  const base = buildDoc(sections as readonly SectionSpec[]);
  const nodes: Record<string, Node> = { ...base.nodes };
  for (const section of sections) {
    if (section.style) {
      const node = nodes[section.id];
      if (node?.type !== 'section') throw new Error('fixture');
      nodes[section.id] = {
        ...node,
        props: { ...node.props, style: { ...node.props.style, ...section.style } },
      };
    }
    for (const child of section.children ?? []) {
      const node = nodes[child.id];
      if (!node || !child.props) continue;
      const { style, ...rest } = child.props as { style?: Record<string, unknown> };
      const props = node.props as Record<string, unknown> & { style: Record<string, unknown> };
      nodes[child.id] = {
        ...node,
        props: { ...props, ...rest, style: { ...props.style, ...style } },
      } as Node;
    }
  }
  return { ...base, page: { ...base.page, ...page }, nodes };
}

const one = (type: LeafType, props?: Record<string, unknown>, page = {}) =>
  doc([{ id: 's', children: [{ id: 'n', type, props }] }], page);

const ids = (findings: Finding[]) => findings.map((f) => f.nodeId);

describe('rule registry', () => {
  it('has the 12 SPEC §12.3 rules in table order, with unique ids', () => {
    expect(RULES.map((r) => r.id)).toEqual([
      'a11y/image-alt',
      'a11y/heading-order',
      'a11y/color-contrast',
      'a11y/button-label',
      'seo/title',
      'seo/description',
      'seo/h1-count',
      'security/unsafe-url',
      'design/button-no-link',
      'design/min-font-size',
      'design/empty-section',
      'design/font-family-count',
    ]);
  });

  it('every finding matches its rule and the Issue shape', () => {
    const page = doc(
      [
        { id: 's0' },
        {
          id: 's1',
          children: [
            { id: 'h', type: 'heading', props: { level: 4, style: { color: '#eeeeee' } } },
            { id: 'i', type: 'image', props: { src: 'javascript:x' } },
            { id: 'b', type: 'button', props: { label: ' ', href: '' } },
          ],
        },
      ],
      { title: '', description: '' },
    );
    for (const r of RULES) {
      for (const finding of r.check(page)) {
        expect(finding.ruleId).toBe(r.id);
        expect(finding.category).toBe(r.category);
        expect(IssueSchema.safeParse({ ...finding, id: 'x', source: 'test' }).success).toBe(true);
      }
    }
  });
});

describe('a11y/image-alt (error)', () => {
  const check = (props: Record<string, unknown>) =>
    rule('a11y/image-alt').check(one('image', props));

  it('flags an empty or whitespace alt on a non-decorative image', () => {
    for (const alt of ['', '   ', '\n\t']) {
      const [finding, ...rest] = check({ alt, decorative: false });
      expect(rest).toEqual([]);
      expect(finding).toMatchObject({
        nodeId: 'n',
        severity: 'error',
        message: 'Image missing alt text',
      });
    }
  });

  it('does not flag an image with alt text, or a decorative one', () => {
    expect(check({ alt: 'A cat', decorative: false })).toEqual([]);
    expect(check({ alt: '', decorative: true })).toEqual([]);
  });
});

describe('a11y/heading-order (warning)', () => {
  const check = (levels: number[]) =>
    rule('a11y/heading-order').check(
      doc([
        {
          id: 's',
          children: levels.map((level, i) => ({ id: `h${i}`, type: 'heading', props: { level } })),
        },
      ]),
    );

  it('flags a heading more than one level deeper than the previous one', () => {
    const findings = check([1, 3]);
    expect(ids(findings)).toEqual(['h1']);
    expect(findings[0]?.message).toBe('Heading level skips from h1 to h3');
  });

  it('allows going one deeper, staying, or going back up any amount', () => {
    expect(check([1, 2, 3])).toEqual([]);
    expect(check([2, 2, 3, 1, 2])).toEqual([]);
    expect(check([1, 2, 3, 4, 1, 2])).toEqual([]);
  });

  it('never flags the first heading (P9-D5)', () => {
    expect(check([3])).toEqual([]);
    expect(check([4, 5])).toEqual([]);
  });

  it('follows document order across Sections', () => {
    const findings = rule('a11y/heading-order').check(
      doc([
        { id: 's1', children: [{ id: 'a', type: 'heading', props: { level: 2 } }] },
        { id: 's2', children: [{ id: 'b', type: 'heading', props: { level: 4 } }] },
      ]),
    );
    expect(ids(findings)).toEqual(['b']);
  });

  it('counts empty headings, which still render as heading elements (P9-D5)', () => {
    const findings = rule('a11y/heading-order').check(
      doc([
        {
          id: 's',
          children: [
            { id: 'a', type: 'heading', props: { level: 1 } },
            { id: 'b', type: 'heading', props: { level: 2, text: '' } },
            { id: 'c', type: 'heading', props: { level: 3 } },
          ],
        },
      ]),
    );
    expect(findings).toEqual([]);
  });
});

describe('a11y/color-contrast (error)', () => {
  const check = (type: LeafType, props: Record<string, unknown>, sectionStyle?: object) =>
    rule('a11y/color-contrast').check(
      doc([
        {
          id: 's',
          style: sectionStyle as Record<string, unknown>,
          children: [{ id: 'n', type, props }],
        },
      ]),
    );

  it('passes the defaults (page text #000000e0 on white; the default Button)', () => {
    expect(check('text', {})).toEqual([]);
    expect(check('heading', {})).toEqual([]);
    expect(check('button', {})).toEqual([]);
  });

  it('flags normal text below 4.5:1 with the truncated measured ratio', () => {
    // #777777 on white = 4.478…
    const [finding] = check('text', { style: { color: '#777777' } });
    expect(finding).toMatchObject({
      nodeId: 'n',
      severity: 'error',
      message: 'Contrast 4.47:1 is below 4.5:1',
    });
  });

  it('passes normal text at #767676 (4.54:1)', () => {
    expect(check('text', { style: { color: '#767676' } })).toEqual([]);
  });

  it('uses 3:1 for large text: 24px, or 18.66px bold', () => {
    // #949494 on white = 3.03, #959595 = 2.995
    expect(
      check('text', { style: { color: '#949494', fontSize: { value: 24, unit: 'px' } } }),
    ).toEqual([]);
    expect(
      check('text', { style: { color: '#959595', fontSize: { value: 24, unit: 'px' } } })[0]
        ?.message,
    ).toBe('Contrast 2.99:1 is below 3:1');
    expect(
      check('text', {
        style: { color: '#949494', fontSize: { value: 18.66, unit: 'px' }, fontWeight: 700 },
      }),
    ).toEqual([]);
    // 18.66px at 600 is not large: 4.5:1 applies.
    expect(
      check('text', {
        style: { color: '#949494', fontSize: { value: 18.66, unit: 'px' }, fontWeight: 600 },
      }),
    ).toHaveLength(1);
    // A default h2 (21px bold) is large; a default h3 (16.38px) is not.
    expect(check('heading', { level: 2, style: { color: '#949494' } })).toEqual([]);
    expect(check('heading', { level: 3, style: { color: '#949494' } })).toHaveLength(1);
  });

  it('uses the effective background: the Section, and alpha layers', () => {
    // Page-colored text on a black Section fails; white text on it passes.
    expect(check('text', {}, { backgroundColor: '#000000' })).toHaveLength(1);
    expect(check('text', { style: { color: '#ffffff' } }, { backgroundColor: '#000000' })).toEqual(
      [],
    );
    // A transparent node background falls through to the black Section.
    expect(
      check('text', { style: { backgroundColor: '#ffffff00' } }, { backgroundColor: '#000000' }),
    ).toHaveLength(1);
    // A Button's own background wins over the Section's.
    expect(check('button', {}, { backgroundColor: '#0958d9' })).toEqual([]);
    expect(check('button', { style: { color: '#0958d9' } })).toHaveLength(1);
  });

  it('flags fully transparent text (1:1)', () => {
    expect(check('text', { style: { color: '#00000000' } })[0]?.message).toBe(
      'Contrast 1.00:1 is below 4.5:1',
    );
  });

  it('skips empty or whitespace text and labels (P9-D5), and Images', () => {
    expect(check('text', { text: '  ', style: { color: '#ffffff' } })).toEqual([]);
    expect(check('button', { label: '', style: { color: '#0958d9' } })).toEqual([]);
    expect(check('image', { alt: 'x' })).toEqual([]);
  });
});

describe('a11y/button-label (error)', () => {
  it('flags an empty or whitespace label', () => {
    for (const label of ['', '  ']) {
      expect(rule('a11y/button-label').check(one('button', { label }))).toMatchObject([
        { nodeId: 'n', severity: 'error', message: 'Button has no label' },
      ]);
    }
  });

  it('does not flag a labelled button', () => {
    expect(rule('a11y/button-label').check(one('button', { label: 'Go' }))).toEqual([]);
  });
});

describe('seo/title (error / warning)', () => {
  const check = (title: string) => rule('seo/title').check(one('text', {}, { title }));

  it('empty or whitespace is an error, tied to the page', () => {
    for (const title of ['', '   ']) {
      expect(check(title)).toEqual([
        expect.objectContaining({
          nodeId: null,
          severity: 'error',
          message: 'Page title is empty',
        }),
      ]);
    }
  });

  it('more than 60 characters is a warning; exactly 60 passes', () => {
    expect(check('a'.repeat(60))).toEqual([]);
    expect(check('a'.repeat(61))).toEqual([
      expect.objectContaining({
        severity: 'warning',
        message: 'Page title is longer than 60 characters',
      }),
    ]);
  });

  it('counts characters (code points), not UTF-16 units, after trimming', () => {
    expect(check('😀'.repeat(60))).toEqual([]);
    expect(check(`  ${'a'.repeat(60)}  `)).toEqual([]);
  });
});

describe('seo/description (warning)', () => {
  const check = (description: string) =>
    rule('seo/description').check(one('text', {}, { description }));

  it('empty or whitespace is a warning', () => {
    expect(check(' ')).toEqual([
      expect.objectContaining({
        nodeId: null,
        severity: 'warning',
        message: 'Page description is empty',
      }),
    ]);
  });

  it('more than 160 characters is a warning; exactly 160 passes', () => {
    expect(check('d'.repeat(160))).toEqual([]);
    expect(check('d'.repeat(161))[0]?.message).toBe(
      'Page description is longer than 160 characters',
    );
  });
});

describe('seo/h1-count (warning)', () => {
  const check = (levels: number[]) =>
    rule('seo/h1-count').check(
      doc([
        {
          id: 's',
          children: levels.map((level, i) => ({ id: `h${i}`, type: 'heading', props: { level } })),
        },
      ]),
    );

  it('flags no h1 and more than one h1, at page level', () => {
    expect(check([2, 3])).toEqual([
      expect.objectContaining({ nodeId: null, message: 'Page has no h1 heading' }),
    ]);
    expect(check([1, 2, 1])[0]?.message).toBe('Page has 2 h1 headings; use one');
  });

  it('passes exactly one h1', () => {
    expect(check([1, 2])).toEqual([]);
  });
});

describe('security/unsafe-url (error)', () => {
  it('flags a non-empty href or src that safeUrl rejects', () => {
    expect(
      rule('security/unsafe-url').check(one('button', { href: 'javascript:alert(1)' })),
    ).toEqual([
      expect.objectContaining({
        nodeId: 'n',
        severity: 'error',
        message: 'Unsafe link URL; it is removed from the export',
      }),
    ]);
    // `data:` is not an allowed image protocol.
    expect(
      rule('security/unsafe-url').check(one('image', { src: 'data:image/png;base64,AAAA' }))[0]
        ?.message,
    ).toBe('Unsafe image URL; it is removed from the export');
    // A link-only protocol is unsafe for an image.
    expect(rule('security/unsafe-url').check(one('image', { src: 'mailto:a@b.c' }))).toHaveLength(
      1,
    );
  });

  it('does not flag safe, empty or whitespace-only URLs (P9-D5)', () => {
    for (const href of ['https://example.com', '#top', 'mailto:a@b.c', '', '   ']) {
      expect(rule('security/unsafe-url').check(one('button', { href }))).toEqual([]);
    }
    for (const src of ['https://example.com/a.png', '/a.png', '']) {
      expect(rule('security/unsafe-url').check(one('image', { src }))).toEqual([]);
    }
  });
});

describe('design/button-no-link (warning)', () => {
  it('flags an empty or whitespace href', () => {
    for (const href of ['', '  ']) {
      expect(rule('design/button-no-link').check(one('button', { href }))).toEqual([
        expect.objectContaining({
          nodeId: 'n',
          severity: 'warning',
          message: 'Button has no link; it exports as plain text',
        }),
      ]);
    }
  });

  it('does not flag a button with any non-empty href (unsafe ones are security/unsafe-url)', () => {
    expect(rule('design/button-no-link').check(one('button', { href: '#x' }))).toEqual([]);
    expect(rule('design/button-no-link').check(one('button', { href: 'javascript:x' }))).toEqual(
      [],
    );
  });
});

describe('design/min-font-size (warning)', () => {
  const check = (type: LeafType, props: Record<string, unknown>) =>
    rule('design/min-font-size').check(one(type, props));

  it('flags a computed size below 12px', () => {
    expect(check('text', { style: { fontSize: { value: 11, unit: 'px' } } })).toEqual([
      expect.objectContaining({
        nodeId: 'n',
        severity: 'warning',
        message: 'Font size 11px is below 12px',
      }),
    ]);
    // rem: 0.7 × 16 = 11.2
    expect(check('button', { style: { fontSize: { value: 0.7, unit: 'rem' } } })[0]?.message).toBe(
      'Font size 11.2px is below 12px',
    );
  });

  it('passes exactly 12px and the Text/Button default (14px)', () => {
    expect(check('text', { style: { fontSize: { value: 12, unit: 'px' } } })).toEqual([]);
    expect(check('text', {})).toEqual([]);
    expect(check('button', {})).toEqual([]);
  });

  it('flags default h5 (11.62px) and h6 (9.38px), not h4 (P9-D2)', () => {
    expect(check('heading', { level: 5 })[0]?.message).toBe('Font size 11.62px is below 12px');
    expect(check('heading', { level: 6 })[0]?.message).toBe('Font size 9.38px is below 12px');
    expect(check('heading', { level: 4 })).toEqual([]);
  });

  it('ignores Images and Sections', () => {
    expect(check('image', {})).toEqual([]);
  });
});

describe('design/empty-section (info)', () => {
  it('flags each Section without children', () => {
    const findings = rule('design/empty-section').check(
      doc([{ id: 'a' }, { id: 'b', children: [{ id: 't', type: 'text' }] }, { id: 'c' }]),
    );
    expect(ids(findings)).toEqual(['a', 'c']);
    expect(findings[0]).toMatchObject({ severity: 'info', message: 'Section is empty' });
  });
});

describe('design/font-family-count (info)', () => {
  const check = (families: (string | undefined)[]) =>
    rule('design/font-family-count').check(
      doc([
        {
          id: 's',
          children: families.map((fontFamily, i) => ({
            id: `t${i}`,
            type: 'text',
            props: { style: fontFamily ? { fontFamily } : {} },
          })),
        },
      ]),
    );

  it('flags more than 2 distinct effective families, at page level', () => {
    expect(check(['serif', 'mono', undefined])).toEqual([
      expect.objectContaining({
        nodeId: null,
        severity: 'info',
        message: 'Page uses 3 font families; use at most 2',
      }),
    ]);
  });

  it('counts an unset family as system (P9-D5)', () => {
    expect(check(['system', undefined, 'serif'])).toEqual([]);
    expect(check(['serif', 'mono'])).toEqual([]);
  });

  it('ignores Images and Sections', () => {
    expect(rule('design/font-family-count').check(one('image', {}))).toEqual([]);
  });
});
