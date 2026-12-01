import { describe, expect, it } from 'vitest';
import { COMPONENT_TYPES } from '../components/types';
import { sequentialIds } from './__fixtures__/builders';
import {
  createDefaultPageSettings,
  createEmptyDocument,
  createNode,
  createSectionNode,
} from './factory';
import { checkInvariants } from './invariants';
import { NodeSchema, PageDocumentSchema, PageSettingsSchema } from './schema';

describe('factory', () => {
  it.each(COMPONENT_TYPES)('createNode(%s) produces a schema-valid node with defaults', (type) => {
    const node = createNode(type, `${type}-1`);
    expect(node.type).toBe(type);
    expect(node.id).toBe(`${type}-1`);
    expect(NodeSchema.safeParse(node).success).toBe(true);
  });

  it('createSectionNode copies the children list', () => {
    const children = ['a', 'b'];
    const section = createSectionNode('s', children);
    expect(section.children).toEqual(children);
    expect(section.children).not.toBe(children);
    expect(createSectionNode('s2').children).toEqual([]);
  });

  it('default page settings are valid and fresh on every call', () => {
    const a = createDefaultPageSettings();
    expect(PageSettingsSchema.safeParse(a).success).toBe(true);
    expect(a).toEqual({ title: 'Untitled page', description: '', lang: 'en' });
    expect(createDefaultPageSettings()).not.toBe(a);
  });

  it('createEmptyDocument has one empty section and satisfies schema and invariants', () => {
    const doc = createEmptyDocument(sequentialIds('d'));
    expect(doc.rootIds).toEqual(['d-1']);
    expect(doc.nodes['d-1']).toMatchObject({ type: 'section', children: [] });
    expect(PageDocumentSchema.safeParse(doc).success).toBe(true);
    expect(checkInvariants(doc)).toEqual([]);
  });
});
