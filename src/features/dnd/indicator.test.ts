import { describe, expect, it } from 'vitest';
import { buildDoc } from '@/core/model/__fixtures__/builders';
import type { DragPreview } from './dragController';
import { indicatorFor } from './indicator';

/** s1 (column): [h1, t1]; s2: [] */
const doc = buildDoc([
  {
    id: 's1',
    children: [
      { id: 'h1', type: 'heading' },
      { id: 't1', type: 'text' },
    ],
  },
  { id: 's2' },
]);
const source = { kind: 'library', type: 'text' } as const;
const preview = (parentId: string | null, index: number, valid = true): DragPreview => ({
  source,
  slot: { parentId, index },
  plan: valid ? { kind: 'add', type: 'text', placement: { parentId, index } } : null,
});

describe('indicatorFor (P6-D3: drawn without changing layout)', () => {
  it.each([
    [
      'before the first leaf',
      preview('s1', 0),
      { kind: 'edge', nodeId: 'h1', edge: 'before', axis: 'y' },
    ],
    [
      'before the second leaf',
      preview('s1', 1),
      { kind: 'edge', nodeId: 't1', edge: 'before', axis: 'y' },
    ],
    [
      'after the last leaf',
      preview('s1', 2),
      { kind: 'edge', nodeId: 't1', edge: 'after', axis: 'y' },
    ],
    ['inside an empty Section', preview('s2', 0), { kind: 'inside', sectionId: 's2' }],
    ['in a root gap', preview(null, 1), { kind: 'gap', index: 1 }],
  ])('%s', (_name, p, expected) => {
    expect(indicatorFor(doc, p)).toEqual(expected);
  });

  it('shows nothing for no preview, an invalid plan or no slot', () => {
    expect(indicatorFor(doc, null)).toBeNull();
    expect(indicatorFor(doc, preview('s1', 0, false))).toBeNull();
    expect(indicatorFor(doc, { source, slot: null, plan: null })).toBeNull();
  });

  it('uses the x-axis in row Sections', () => {
    const s1 = doc.nodes.s1;
    if (s1?.type !== 'section') throw new Error('fixture');
    const row = {
      ...doc,
      nodes: { ...doc.nodes, s1: { ...s1, props: { ...s1.props, direction: 'row' as const } } },
    };
    expect(indicatorFor(row, preview('s1', 0))).toMatchObject({ axis: 'x' });
  });
});
