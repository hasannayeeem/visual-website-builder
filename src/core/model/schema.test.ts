import { describe, expect, it } from 'vitest';
import { registry } from '../registry';
import { TEXT_LIMITS } from './limits';
import {
  NodeIdSchema,
  NodeSchema,
  PageDocumentSchema,
  PageSettingsSchema,
  type PageDocument,
} from './schema';

const node = <T extends keyof typeof registry>(type: T, id = 'n1') => ({
  id,
  type,
  props: registry[type].createDefaultProps(),
  ...(type === 'section' ? { children: [] } : {}),
});

describe('NodeIdSchema', () => {
  it.each(['a', 'n1', '8c1f0a2e-55b4-4e1e-9d7c-2f3b1a6c9d10', 'A_b-9'])('accepts %s', (id) => {
    expect(NodeIdSchema.safeParse(id).success).toBe(true);
  });

  it.each([
    '',
    'has space',
    'a/b',
    '<x>',
    'x'.repeat(129),
    '__proto__',
    'constructor',
    'prototype',
  ])('rejects %j', (id) => {
    expect(NodeIdSchema.safeParse(id).success).toBe(false);
  });
});

describe('NodeSchema', () => {
  it('accepts a default node of every component type', () => {
    for (const type of Object.keys(registry) as (keyof typeof registry)[]) {
      expect(NodeSchema.safeParse(node(type)).success, type).toBe(true);
    }
  });

  it('rejects unknown component types', () => {
    expect(NodeSchema.safeParse({ ...node('text'), type: 'video' }).success).toBe(false);
  });

  it('rejects extra keys on the node and on props (strict)', () => {
    expect(NodeSchema.safeParse({ ...node('text'), extra: true }).success).toBe(false);
    const n = node('text');
    expect(NodeSchema.safeParse({ ...n, props: { ...n.props, colour: '#000' } }).success).toBe(
      false,
    );
  });

  it('rejects children on leaf nodes and requires children on sections (I6)', () => {
    expect(NodeSchema.safeParse({ ...node('heading'), children: [] }).success).toBe(false);
    const sectionWithoutChildren: Record<string, unknown> = { ...node('section') };
    delete sectionWithoutChildren.children;
    expect(NodeSchema.safeParse(sectionWithoutChildren).success).toBe(false);
  });

  it('rejects props of another type', () => {
    expect(
      NodeSchema.safeParse({ id: 'n', type: 'heading', props: registry.text.createDefaultProps() })
        .success,
    ).toBe(false);
  });

  const atLimit = (n: number) => 'x'.repeat(n);
  it.each([
    ['heading', 'text', TEXT_LIMITS.headingText],
    ['text', 'text', TEXT_LIMITS.bodyText],
    ['button', 'label', TEXT_LIMITS.buttonLabel],
    ['button', 'href', TEXT_LIMITS.url],
    ['image', 'src', TEXT_LIMITS.url],
    ['image', 'alt', TEXT_LIMITS.alt],
  ] as const)('%s.%s accepts exactly the limit and rejects one more', (type, key, limit) => {
    const n = node(type);
    expect(
      NodeSchema.safeParse({ ...n, props: { ...n.props, [key]: atLimit(limit) } }).success,
    ).toBe(true);
    expect(
      NodeSchema.safeParse({ ...n, props: { ...n.props, [key]: atLimit(limit + 1) } }).success,
    ).toBe(false);
  });

  it('stores unsafe URLs as plain strings (validated at export, SPEC §11.5)', () => {
    const n = node('button');
    expect(
      NodeSchema.safeParse({ ...n, props: { ...n.props, href: 'javascript:alert(1)' } }).success,
    ).toBe(true);
  });
});

describe('PageSettingsSchema', () => {
  const valid = { title: 'Home', description: '', lang: 'en' };

  it.each(['en', 'de', 'fil', 'en-US', 'zh-Hant-TW', 'sr-Latn'])('accepts lang %s', (lang) => {
    expect(PageSettingsSchema.safeParse({ ...valid, lang }).success).toBe(true);
  });

  it.each(['', 'e', 'english', 'en_US', 'en-', 'en-a', '"><script>'])('rejects lang %j', (lang) => {
    expect(PageSettingsSchema.safeParse({ ...valid, lang }).success).toBe(false);
  });

  it('enforces title and description limits', () => {
    expect(PageSettingsSchema.safeParse({ ...valid, title: 'x'.repeat(200) }).success).toBe(true);
    expect(PageSettingsSchema.safeParse({ ...valid, title: 'x'.repeat(201) }).success).toBe(false);
    expect(PageSettingsSchema.safeParse({ ...valid, description: 'x'.repeat(500) }).success).toBe(
      true,
    );
    expect(PageSettingsSchema.safeParse({ ...valid, description: 'x'.repeat(501) }).success).toBe(
      false,
    );
  });

  it('rejects unknown keys', () => {
    expect(PageSettingsSchema.safeParse({ ...valid, favicon: 'x' }).success).toBe(false);
  });
});

describe('PageDocumentSchema', () => {
  const doc: PageDocument = {
    page: { title: 'Home', description: '', lang: 'en' },
    rootIds: ['s1'],
    nodes: {
      s1: { ...node('section', 's1'), children: ['t1'] } as PageDocument['nodes'][string],
      t1: node('text', 't1') as PageDocument['nodes'][string],
    },
  };

  it('accepts a well-formed document', () => {
    expect(PageDocumentSchema.safeParse(doc).success).toBe(true);
  });

  it('rejects invalid nodes inside the record and unknown top-level keys', () => {
    expect(
      PageDocumentSchema.safeParse({ ...doc, nodes: { ...doc.nodes, x: { id: 'x' } } }).success,
    ).toBe(false);
    expect(PageDocumentSchema.safeParse({ ...doc, version: 2 }).success).toBe(false);
  });
});
