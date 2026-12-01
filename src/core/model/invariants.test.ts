import { describe, expect, it } from 'vitest';
import { buildDoc } from './__fixtures__/builders';
import { createNode, createSectionNode } from './factory';
import { checkInvariants } from './invariants';
import type { PageDocument } from './schema';

const valid = buildDoc([
  {
    id: 's1',
    children: [
      { id: 'h1', type: 'heading' },
      { id: 't1', type: 'text' },
    ],
  },
  { id: 's2' },
]);

const codes = (doc: PageDocument) => checkInvariants(doc).map((v) => `${v.code}:${v.nodeId}`);

describe('checkInvariants', () => {
  it('returns no violations for a valid document', () => {
    expect(checkInvariants(valid)).toEqual([]);
  });

  it('returns no violations for an empty document', () => {
    expect(checkInvariants({ ...valid, rootIds: [], nodes: {} })).toEqual([]);
  });

  it('I1: root ID missing from nodes', () => {
    expect(codes({ ...valid, rootIds: [...valid.rootIds, 'ghost'] })).toEqual([
      'I1_ROOT_MISSING:ghost',
    ]);
  });

  it('I1: root ID that is not a section', () => {
    const doc = { ...valid, rootIds: [...valid.rootIds, 't1'] };
    expect(codes(doc)).toContain('I1_ROOT_NOT_SECTION:t1');
  });

  it('I2: child ID missing from nodes', () => {
    const s2 = createSectionNode('s2', ['ghost']);
    expect(codes({ ...valid, nodes: { ...valid.nodes, s2 } })).toEqual(['I2_CHILD_MISSING:ghost']);
  });

  it('I2: child that is a section (nested sections)', () => {
    const s1 = createSectionNode('s1', ['h1', 't1', 's2']);
    const doc = { ...valid, rootIds: ['s1'], nodes: { ...valid.nodes, s1 } };
    expect(codes(doc)).toEqual(['I2_CHILD_IS_SECTION:s2']);
  });

  it('I3: orphan node referenced nowhere', () => {
    const doc = { ...valid, nodes: { ...valid.nodes, o1: createNode('text', 'o1') } };
    expect(codes(doc)).toEqual(['I3_ORPHAN:o1']);
  });

  it('I3: node referenced by two parents', () => {
    const s2 = createSectionNode('s2', ['t1']);
    expect(codes({ ...valid, nodes: { ...valid.nodes, s2 } })).toEqual(['I3_MULTIPLE_PARENTS:t1']);
  });

  it('I4: duplicate ID within rootIds', () => {
    expect(codes({ ...valid, rootIds: ['s1', 's2', 's1'] })).toEqual(['I4_DUPLICATE_ROOT:s1']);
  });

  it('I4: duplicate ID within one children list', () => {
    const s1 = createSectionNode('s1', ['h1', 't1', 'h1']);
    expect(codes({ ...valid, nodes: { ...valid.nodes, s1 } })).toEqual(['I4_DUPLICATE_CHILD:h1']);
  });

  it('I5: record key differs from the node id', () => {
    const { t1, ...rest } = valid.nodes;
    const s1 = createSectionNode('s1', ['h1', 'x1']);
    const doc = { ...valid, nodes: { ...rest, s1, x1: t1! } };
    expect(codes(doc)).toEqual(['I5_KEY_MISMATCH:x1']);
  });

  it('I6: children on a leaf node', () => {
    const leaf = {
      ...createNode('text', 't1'),
      children: [],
    } as unknown as PageDocument['nodes'][string];
    expect(codes({ ...valid, nodes: { ...valid.nodes, t1: leaf } })).toEqual([
      'I6_CHILDREN_ON_LEAF:t1',
    ]);
  });

  it('reports every violation with a human-readable message', () => {
    const broken = { ...valid, rootIds: ['s1', 's1', 'ghost'] };
    const violations = checkInvariants(broken);
    expect(violations.length).toBeGreaterThanOrEqual(2);
    for (const v of violations) expect(v.message.length).toBeGreaterThan(0);
  });
});
