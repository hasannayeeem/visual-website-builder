import { describe, expect, it } from 'vitest';
import { COMPONENT_TYPES, type ComponentType, type LeafType } from '../components/types';
import { buildDoc, deepFreeze, sequentialIds, type SectionSpec } from './__fixtures__/builders';
import { createRandom, type Random } from './__fixtures__/prng';
import { dropSlots, resolveDrop, type DragSource, type DropSlot } from './drop';
import { addNode, moveNode } from './operations';
import type { PageDocument } from './schema';

/** s1: [h1, t1, b1], s2: [i1], s3: [] */
const doc = deepFreeze(
  buildDoc([
    {
      id: 's1',
      children: [
        { id: 'h1', type: 'heading' },
        { id: 't1', type: 'text' },
        { id: 'b1', type: 'button' },
      ],
    },
    { id: 's2', children: [{ id: 'i1', type: 'image' }] },
    { id: 's3' },
  ]),
);
const empty: PageDocument = deepFreeze({ ...doc, rootIds: [], nodes: {} });

const LEAF_TYPES = COMPONENT_TYPES.filter((t): t is LeafType => t !== 'section');
const node = (id: string): DragSource => ({ kind: 'node', id });
const library = (type: ComponentType): DragSource => ({ kind: 'library', type });
const slot = (parentId: string | null, index: number): DropSlot => ({ parentId, index });
const key = (s: { parentId: string | null; index: number }) => `${s.parentId ?? 'root'}:${s.index}`;

describe('resolveDrop (SPEC §8.3, P6-D1)', () => {
  describe('missing or malformed input → null', () => {
    it.each([
      ['no slot', node('h1'), null],
      ['unknown source node', node('nope'), slot('s1', 0)],
      ['unknown slot parent', node('h1'), slot('nope', 0)],
      ['slot parent is a leaf', node('h1'), slot('t1', 0)],
      ['index past the end', node('h1'), slot('s2', 2)],
      ['negative index', node('h1'), slot('s2', -1)],
      ['fractional index', node('h1'), slot('s2', 0.5)],
      ['library item with no slot', library('text'), null],
    ])('%s', (_name, source, target) => {
      expect(resolveDrop(doc, source, target)).toBeNull();
    });
  });

  describe('moving a leaf', () => {
    it.each([
      ['slot directly before itself', slot('s1', 0)],
      ['slot directly after itself', slot('s1', 1)],
    ])('%s is a no-op at its current position', (_name, target) => {
      expect(resolveDrop(doc, node('h1'), target)).toEqual({
        kind: 'move',
        id: 'h1',
        placement: { parentId: 's1', index: 0 },
        noop: true,
      });
    });

    it.each([
      ['down by one (after-removal index)', 'h1', slot('s1', 2), { parentId: 's1', index: 1 }],
      ['to the end of its Section', 'h1', slot('s1', 3), { parentId: 's1', index: 2 }],
      ['up to the start', 'b1', slot('s1', 0), { parentId: 's1', index: 0 }],
      ['up by one', 'b1', slot('s1', 1), { parentId: 's1', index: 1 }],
      ['into another Section, before its leaf', 't1', slot('s2', 0), { parentId: 's2', index: 0 }],
      ['into another Section, after its leaf', 't1', slot('s2', 1), { parentId: 's2', index: 1 }],
      ['into an empty Section', 'h1', slot('s3', 0), { parentId: 's3', index: 0 }],
      [
        'out of a later Section into an earlier one',
        'i1',
        slot('s1', 3),
        { parentId: 's1', index: 3 },
      ],
    ])('%s', (_name, id, target, placement) => {
      expect(resolveDrop(doc, node(id), target)).toEqual({
        kind: 'move',
        id,
        placement,
        noop: false,
      });
    });

    it.each([
      ['root slot between Sections (US-1 root gap)', slot(null, 1)],
      ['root slot at the start', slot(null, 0)],
      ['root slot at the end', slot(null, 3)],
    ])('rejects a %s', (_name, target) => {
      expect(resolveDrop(doc, node('t1'), target)).toBeNull();
    });
  });

  describe('moving a Section', () => {
    it.each([slot(null, 0), slot(null, 1)])('slot %j next to itself is a no-op', (target) => {
      expect(resolveDrop(doc, node('s1'), target)).toEqual({
        kind: 'move',
        id: 's1',
        placement: { parentId: null, index: 0 },
        noop: true,
      });
    });

    it.each([
      ['to the end', 's1', slot(null, 3), { parentId: null, index: 2 }],
      ['to the start (US-4 swap)', 's2', slot(null, 0), { parentId: null, index: 0 }],
      ['last to the start', 's3', slot(null, 0), { parentId: null, index: 0 }],
    ])('%s', (_name, id, target, placement) => {
      expect(resolveDrop(doc, node(id), target)).toEqual({
        kind: 'move',
        id,
        placement,
        noop: false,
      });
    });

    it.each([
      ['into another Section (US-4)', 's1', slot('s2', 0)],
      ['into an empty Section', 's1', slot('s3', 0)],
      ['into itself', 's2', slot('s2', 0)],
    ])('rejects a move %s', (_name, id, target) => {
      expect(resolveDrop(doc, node(id), target)).toBeNull();
    });
  });

  describe('adding from the library', () => {
    it('adds a leaf at a slot inside a Section (US-1)', () => {
      expect(resolveDrop(doc, library('heading'), slot('s2', 1))).toEqual({
        kind: 'add',
        type: 'heading',
        placement: { parentId: 's2', index: 1 },
      });
    });

    it('adds a Section at a root slot', () => {
      expect(resolveDrop(doc, library('section'), slot(null, 1))).toEqual({
        kind: 'add',
        type: 'section',
        placement: { parentId: null, index: 1 },
      });
    });

    it.each([
      ['a leaf into a root gap (US-1)', 'text', slot(null, 1)],
      ['a Section into a Section', 'section', slot('s1', 0)],
    ])('rejects %s', (_name, type, target) => {
      expect(resolveDrop(doc, library(type as ComponentType), target)).toBeNull();
    });

    describe('on an empty page (D4, via addNode)', () => {
      it.each(COMPONENT_TYPES)('accepts a %s at root slot 0', (type) => {
        expect(resolveDrop(empty, library(type), slot(null, 0))).toEqual({
          kind: 'add',
          type,
          placement: { parentId: null, index: 0 },
        });
      });

      it('rejects any other root index', () => {
        expect(resolveDrop(empty, library('text'), slot(null, 1))).toBeNull();
      });
    });
  });

  it('never mutates the document (deep-frozen input; strict mode would throw)', () => {
    const before = JSON.stringify(doc);
    for (const source of [node('h1'), node('s2'), library('text'), library('section')]) {
      for (const parentId of [null, 's1', 's2', 's3']) {
        for (let index = 0; index < 5; index += 1) resolveDrop(doc, source, slot(parentId, index));
      }
    }
    expect(JSON.stringify(doc)).toBe(before);
  });
});

describe('dropSlots (SPEC §8.2, P6-D7)', () => {
  it('a leaf: every Section slot in document order, its own two slots merged', () => {
    expect(dropSlots(doc, node('h1')).map(key)).toEqual([
      's1:0', // current position (slots 0 and 1 merged)
      's1:2',
      's1:3',
      's2:0',
      's2:1',
      's3:0', // empty Section reachable
    ]);
    expect(dropSlots(doc, node('t1')).map(key)).toEqual([
      's1:0',
      's1:1', // current position (slots 1 and 2 merged)
      's1:3',
      's2:0',
      's2:1',
      's3:0',
    ]);
  });

  it('a Section: root slots only, its own two slots merged', () => {
    expect(dropSlots(doc, node('s2')).map(key)).toEqual(['root:0', 'root:1', 'root:3']);
  });

  it('library items: every valid slot; nothing at the root for leaves', () => {
    expect(dropSlots(doc, library('text')).map(key)).toEqual([
      's1:0',
      's1:1',
      's1:2',
      's1:3',
      's2:0',
      's2:1',
      's3:0',
    ]);
    expect(dropSlots(doc, library('section')).map(key)).toEqual([
      'root:0',
      'root:1',
      'root:2',
      'root:3',
    ]);
  });

  it('an empty page offers root slot 0 to every library type (D4)', () => {
    for (const type of COMPONENT_TYPES) {
      expect(dropSlots(empty, library(type)).map(key)).toEqual(['root:0']);
    }
  });

  it('a missing source has no slots', () => {
    expect(dropSlots(doc, node('nope'))).toEqual([]);
  });
});

/** Random document: 0–4 Sections, each with 0–4 leaves. */
function randomDoc(rng: Random): PageDocument {
  let counter = 0;
  const sections: SectionSpec[] = Array.from({ length: rng.int(5) }, () => ({
    id: `s${(counter += 1)}`,
    children: Array.from({ length: rng.int(5) }, () => ({
      id: `l${(counter += 1)}`,
      type: rng.pick(LEAF_TYPES),
    })),
  }));
  return deepFreeze(buildDoc(sections));
}

/** Every placement the real operation accepts (the ground truth, independent of drop.ts). */
function acceptedPlacements(d: PageDocument, source: DragSource): Set<string> {
  const accepted = new Set<string>();
  const parents: (string | null)[] = [null, ...d.rootIds];
  for (const parentId of parents) {
    for (let index = 0; index <= Object.keys(d.nodes).length + 1; index += 1) {
      const placement = { parentId, index };
      const result =
        source.kind === 'node'
          ? moveNode(d, source.id, placement)
          : addNode(d, source.type, placement, sequentialIds('probe'));
      if (result.ok) accepted.add(key(placement));
    }
  }
  return accepted;
}

describe('dropSlots and resolveDrop agree with the real operations (seeded, 300 cases)', () => {
  it('slots reach exactly the accepted placements, once each, with one current position', () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const rng = createRandom(seed);
      const d = randomDoc(rng);
      const ids = Object.keys(d.nodes);
      const source: DragSource =
        ids.length > 0 && rng.chance(0.7)
          ? { kind: 'node', id: rng.pick(ids) }
          : { kind: 'library', type: rng.pick(COMPONENT_TYPES) };

      const slots = dropSlots(d, source);
      const plans = slots.map((s) => resolveDrop(d, source, s));
      expect(
        plans.every((plan) => plan !== null),
        `seed ${seed}`,
      ).toBe(true);

      const reached = plans.map((plan) => key(plan!.placement));
      expect(new Set(reached).size, `seed ${seed}: duplicates`).toBe(reached.length);
      expect(new Set(reached), `seed ${seed}`).toEqual(acceptedPlacements(d, source));

      const noops = plans.filter((plan) => plan?.kind === 'move' && plan.noop);
      expect(noops.length, `seed ${seed}`).toBe(source.kind === 'node' ? 1 : 0);
    }
  });
});
