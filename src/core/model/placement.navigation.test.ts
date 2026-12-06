import { describe, expect, it } from 'vitest';
import { buildDoc, deepFreeze, sequentialIds } from './__fixtures__/builders';
import { addNode, moveNode } from './operations';
import { adjacentPlacement, clickAddPlacement } from './placement';
import type { PageDocument } from './schema';

/** s1: [h1, t1], s2: [b1], s3: [] */
const doc = deepFreeze(
  buildDoc([
    {
      id: 's1',
      children: [
        { id: 'h1', type: 'heading' },
        { id: 't1', type: 'text' },
      ],
    },
    { id: 's2', children: [{ id: 'b1', type: 'button' }] },
    { id: 's3' },
  ]),
);
const empty: PageDocument = deepFreeze({ ...doc, rootIds: [], nodes: {} });

const childrenOf = (d: PageDocument, id: string) => {
  const node = d.nodes[id];
  if (node?.type !== 'section') throw new Error(`${id} is not a section`);
  return node.children;
};

describe('clickAddPlacement (SPEC §8.5)', () => {
  describe('leaves', () => {
    it('go after the selected leaf in its section', () => {
      expect(clickAddPlacement(doc, 'text', 'h1')).toEqual({ parentId: 's1', index: 1 });
      expect(clickAddPlacement(doc, 'text', 't1')).toEqual({ parentId: 's1', index: 2 });
    });

    it('go at the end of the selected section', () => {
      expect(clickAddPlacement(doc, 'image', 's2')).toEqual({ parentId: 's2', index: 1 });
      expect(clickAddPlacement(doc, 'image', 's3')).toEqual({ parentId: 's3', index: 0 });
    });

    it('go at the end of the last section when nothing (or an unknown ID) is selected', () => {
      expect(clickAddPlacement(doc, 'button', null)).toEqual({ parentId: 's3', index: 0 });
      expect(clickAddPlacement(doc, 'button', 'ghost')).toEqual({ parentId: 's3', index: 0 });
    });

    it('go to the root in an empty document, where addNode creates a section (D4)', () => {
      const placement = clickAddPlacement(empty, 'heading', null);
      expect(placement).toEqual({ parentId: null, index: 0 });
      expect(addNode(empty, 'heading', placement, sequentialIds('n')).ok).toBe(true);
    });
  });

  describe('sections', () => {
    it('go after the selected section', () => {
      expect(clickAddPlacement(doc, 'section', 's1')).toEqual({ parentId: null, index: 1 });
    });

    it('go after the section containing the selected leaf', () => {
      expect(clickAddPlacement(doc, 'section', 'b1')).toEqual({ parentId: null, index: 2 });
    });

    it('go at the end of the root with no selection', () => {
      expect(clickAddPlacement(doc, 'section', null)).toEqual({ parentId: null, index: 3 });
      expect(clickAddPlacement(empty, 'section', null)).toEqual({ parentId: null, index: 0 });
    });
  });

  it('every returned placement is accepted by addNode', () => {
    for (const type of ['heading', 'text', 'image', 'button', 'section'] as const) {
      for (const selected of [null, 's1', 's3', 'h1', 't1', 'b1', 'ghost']) {
        const result = addNode(
          doc,
          type,
          clickAddPlacement(doc, type, selected),
          sequentialIds('n'),
        );
        expect(result.ok, `${type} with ${selected}`).toBe(true);
      }
    }
  });
});

describe('adjacentPlacement (SPEC §8.5 move up/down)', () => {
  it('moves a leaf within its section', () => {
    expect(adjacentPlacement(doc, 't1', 'up')).toEqual({ parentId: 's1', index: 0 });
    expect(adjacentPlacement(doc, 'h1', 'down')).toEqual({ parentId: 's1', index: 1 });
  });

  it('crosses into the end of the previous section when moving up from the top', () => {
    expect(adjacentPlacement(doc, 'b1', 'up')).toEqual({ parentId: 's1', index: 2 });
  });

  it('crosses into the start of the next section when moving down from the bottom', () => {
    expect(adjacentPlacement(doc, 't1', 'down')).toEqual({ parentId: 's2', index: 0 });
    expect(adjacentPlacement(doc, 'b1', 'down')).toEqual({ parentId: 's3', index: 0 });
  });

  it('returns null when no move is possible', () => {
    expect(adjacentPlacement(doc, 'h1', 'up')).toBeNull();
    const lastLeaf = deepFreeze(buildDoc([{ id: 's', children: [{ id: 'x', type: 'text' }] }]));
    expect(adjacentPlacement(lastLeaf, 'x', 'down')).toBeNull();
    expect(adjacentPlacement(lastLeaf, 'x', 'up')).toBeNull();
    expect(adjacentPlacement(doc, 's1', 'up')).toBeNull();
    expect(adjacentPlacement(doc, 's3', 'down')).toBeNull();
    expect(adjacentPlacement(doc, 'ghost', 'up')).toBeNull();
  });

  it('moves sections among root positions', () => {
    expect(adjacentPlacement(doc, 's2', 'up')).toEqual({ parentId: null, index: 0 });
    expect(adjacentPlacement(doc, 's2', 'down')).toEqual({ parentId: null, index: 2 });
  });

  it('every returned placement, applied with moveNode, moves exactly one step', () => {
    const up = moveNode(doc, 'b1', adjacentPlacement(doc, 'b1', 'up')!);
    expect(up.ok && childrenOf(up.value, 's1')).toEqual(['h1', 't1', 'b1']);
    const down = moveNode(doc, 's1', adjacentPlacement(doc, 's1', 'down')!);
    expect(down.ok && down.value.rootIds).toEqual(['s2', 's1', 's3']);
    const within = moveNode(doc, 'h1', adjacentPlacement(doc, 'h1', 'down')!);
    expect(within.ok && childrenOf(within.value, 's1')).toEqual(['t1', 'h1']);
  });
});
