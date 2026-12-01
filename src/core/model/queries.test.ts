import { describe, expect, it } from 'vitest';
import { buildDoc } from './__fixtures__/builders';
import { getNode, locate } from './queries';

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

describe('getNode', () => {
  it('returns own nodes by ID', () => {
    expect(getNode(doc, 't1')?.type).toBe('text');
    expect(getNode(doc, 's2')?.type).toBe('section');
  });

  it.each(['missing', 'constructor', 'toString', '__proto__', 'hasOwnProperty'])(
    'returns undefined for %s (never inherited properties)',
    (id) => {
      expect(getNode(doc, id)).toBeUndefined();
    },
  );
});

describe('locate', () => {
  it('locates root sections with a null parent', () => {
    expect(locate(doc, 's1')).toEqual({ parentId: null, index: 0 });
    expect(locate(doc, 's2')).toEqual({ parentId: null, index: 1 });
  });

  it('locates leaves inside their section', () => {
    expect(locate(doc, 'h1')).toEqual({ parentId: 's1', index: 0 });
    expect(locate(doc, 't1')).toEqual({ parentId: 's1', index: 1 });
  });

  it('returns undefined for unknown or unreferenced nodes', () => {
    expect(locate(doc, 'missing')).toBeUndefined();
    const orphan = { ...doc, nodes: { ...doc.nodes, o1: { ...doc.nodes.t1!, id: 'o1' } } };
    expect(locate(orphan, 'o1')).toBeUndefined();
  });
});
