import { describe, expect, it } from 'vitest';
import { buildDoc } from './__fixtures__/builders';
import { removeNode } from './operations';
import type { PageDocument } from './schema';
import { repairSelection } from './selection';

/** s1: [a, b, c], s2: [d], s3: [] */
const prev = buildDoc([
  {
    id: 's1',
    children: [
      { id: 'a', type: 'text' },
      { id: 'b', type: 'text' },
      { id: 'c', type: 'text' },
    ],
  },
  { id: 's2', children: [{ id: 'd', type: 'image' }] },
  { id: 's3' },
]);

const without = (doc: PageDocument, ...ids: string[]): PageDocument =>
  ids.reduce((acc, id) => {
    const result = removeNode(acc, id);
    if (!result.ok) throw new Error(`cannot remove ${id}`);
    return result.value;
  }, doc);

describe('repairSelection', () => {
  it('keeps null', () => {
    expect(repairSelection(prev, prev, null)).toBeNull();
  });

  it('keeps the selection while the node still exists (even if it moved)', () => {
    expect(repairSelection(prev, without(prev, 'a'), 'b')).toBe('b');
  });

  it('falls back to the next sibling', () => {
    expect(repairSelection(prev, without(prev, 'b'), 'b')).toBe('c');
  });

  it('skips siblings that were also removed', () => {
    expect(repairSelection(prev, without(prev, 'a', 'b'), 'a')).toBe('c');
  });

  it('falls back to the previous sibling when no next sibling remains', () => {
    expect(repairSelection(prev, without(prev, 'c'), 'c')).toBe('b');
    expect(repairSelection(prev, without(prev, 'b', 'c'), 'b')).toBe('a');
  });

  it('falls back to the parent section when no sibling remains', () => {
    expect(repairSelection(prev, without(prev, 'd'), 'd')).toBe('s2');
  });

  it('applies the same order to sections at the root', () => {
    expect(repairSelection(prev, without(prev, 's2'), 's2')).toBe('s3');
    expect(repairSelection(prev, without(prev, 's3'), 's3')).toBe('s2');
  });

  it('returns null when nothing remains (last section deleted)', () => {
    const only = buildDoc([{ id: 's' }]);
    expect(repairSelection(only, without(only, 's'), 's')).toBeNull();
  });

  it('returns null when a removed leaf has no siblings and its section is gone too (SPEC §5.2 chain ends at the parent)', () => {
    expect(repairSelection(prev, without(prev, 's2'), 'd')).toBeNull();
    const single = buildDoc([{ id: 's', children: [{ id: 'x', type: 'text' }] }]);
    expect(repairSelection(single, without(single, 's'), 'x')).toBeNull();
  });

  it('returns null if the selected ID was not placed in the previous document', () => {
    expect(repairSelection(prev, prev, 'ghost')).toBeNull();
  });
});
