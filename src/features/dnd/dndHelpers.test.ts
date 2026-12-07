import { describe, expect, it } from 'vitest';
import { buildDoc } from '@/core/model/__fixtures__/builders';
import type { PageDocument } from '@/core/model/schema';
import { describePlacement, messages } from './announcements';
import {
  libraryDraggableId,
  parseZoneKey,
  sourceFromDraggableId,
  zoneKey,
  type DropZone,
} from './dndIds';
import { innermostZone, slotForPoint, type Box, type MeasuredZone } from './hitTest';
import { keyStep, stepSlot } from './keyboardSlots';

/** s1 (column): [h1, t1]; s2 (row): [b1, b2]; s3: [] */
const base = buildDoc([
  {
    id: 's1',
    children: [
      { id: 'h1', type: 'heading' },
      { id: 't1', type: 'text' },
    ],
  },
  {
    id: 's2',
    children: [
      { id: 'b1', type: 'button' },
      { id: 'b2', type: 'button' },
    ],
  },
  { id: 's3' },
]);
const s2 = base.nodes.s2;
const doc: PageDocument =
  s2?.type === 'section'
    ? { ...base, nodes: { ...base.nodes, s2: { ...s2, props: { ...s2.props, direction: 'row' } } } }
    : base;

const box = (left: number, top: number, right: number, bottom: number): Box => ({
  left,
  top,
  right,
  bottom,
});
const zone = (z: DropZone, rect: Box): MeasuredZone => ({ zone: z, rect });

/**
 * Canvas geometry (y grows downwards):
 *   root-gap 0   y 0–10
 *   s1 header    y 10–30, body y 30–130: h1 y 40–70, t1 y 90–120
 *   root-gap 1   y 130–140
 *   s2 header    y 140–160, body y 160–220 (row): b1 x 10–100, b2 x 200–300 (y 170–210)
 *   root-gap 2   y 220–230
 *   s3 header    y 230–250, body y 250–300 (empty)
 *   root-gap 3   y 300–310
 */
const zones: MeasuredZone[] = [
  zone({ kind: 'root-gap', index: 0 }, box(0, 0, 400, 10)),
  zone({ kind: 'section-header', sectionId: 's1' }, box(0, 10, 400, 30)),
  zone({ kind: 'section-body', sectionId: 's1' }, box(0, 30, 400, 130)),
  zone({ kind: 'leaf', id: 'h1' }, box(10, 40, 390, 70)),
  zone({ kind: 'leaf', id: 't1' }, box(10, 90, 390, 120)),
  zone({ kind: 'root-gap', index: 1 }, box(0, 130, 400, 140)),
  zone({ kind: 'section-header', sectionId: 's2' }, box(0, 140, 400, 160)),
  zone({ kind: 'section-body', sectionId: 's2' }, box(0, 160, 400, 220)),
  zone({ kind: 'leaf', id: 'b1' }, box(10, 170, 100, 210)),
  zone({ kind: 'leaf', id: 'b2' }, box(200, 170, 300, 210)),
  zone({ kind: 'root-gap', index: 2 }, box(0, 220, 400, 230)),
  zone({ kind: 'section-header', sectionId: 's3' }, box(0, 230, 400, 250)),
  zone({ kind: 'section-body', sectionId: 's3' }, box(0, 250, 400, 300)),
  zone({ kind: 'root-gap', index: 3 }, box(0, 300, 400, 310)),
];

describe('dndIds', () => {
  it('round-trips library and node draggable IDs', () => {
    expect(sourceFromDraggableId(libraryDraggableId('heading'))).toEqual({
      kind: 'library',
      type: 'heading',
    });
    expect(sourceFromDraggableId('h1')).toEqual({ kind: 'node', id: 'h1' });
    // Node IDs cannot contain ":", so an unknown "library:" type is not a library item.
    expect(sourceFromDraggableId('library:widget')).toBeNull();
    expect(sourceFromDraggableId(7)).toBeNull();
  });

  it.each<DropZone>([
    { kind: 'leaf', id: 'h1' },
    { kind: 'section-body', sectionId: 's1' },
    { kind: 'section-header', sectionId: 's1' },
    { kind: 'root-gap', index: 2 },
  ])('round-trips zone %j', (z) => {
    expect(parseZoneKey(zoneKey(z))).toEqual(z);
  });

  it.each(['', 'leaf:', 'root-gap:x', 'root-gap:-1', 'other:s1', 'section-body'])(
    'rejects malformed zone key %j',
    (key) => {
      expect(parseZoneKey(key)).toBeNull();
    },
  );
});

describe('innermostZone (P6-D8)', () => {
  it('picks the smallest containing zone (a leaf inside its Section body)', () => {
    expect(innermostZone({ x: 50, y: 50 }, zones)?.zone).toEqual({ kind: 'leaf', id: 'h1' });
  });

  it('a body gap between leaves hits the body, not the nearest leaf', () => {
    expect(innermostZone({ x: 50, y: 80 }, zones)?.zone).toEqual({
      kind: 'section-body',
      sectionId: 's1',
    });
  });

  it.each([
    ['outside the canvas', { x: 500, y: 50 }],
    ['below every zone', { x: 50, y: 400 }],
  ])('%s → null (no nearest-target fallback)', (_name, point) => {
    expect(innermostZone(point, zones)).toBeNull();
  });

  it('an exact tie prefers the deeper kind (leaf over body)', () => {
    const tie = [
      zone({ kind: 'section-body', sectionId: 's1' }, box(0, 0, 10, 10)),
      zone({ kind: 'leaf', id: 'h1' }, box(0, 0, 10, 10)),
    ];
    expect(innermostZone({ x: 5, y: 5 }, tie)?.zone.kind).toBe('leaf');
  });
});

describe('slotForPoint (P6-D8 mapping; validity is decided later by resolveDrop)', () => {
  it.each([
    ['top half of a leaf → before it', { x: 50, y: 45 }, { parentId: 's1', index: 0 }],
    ['bottom half of the same leaf → after it', { x: 50, y: 65 }, { parentId: 's1', index: 1 }],
    ['bottom half of the last leaf → end', { x: 50, y: 118 }, { parentId: 's1', index: 2 }],
    ['body gap between leaves', { x: 50, y: 80 }, { parentId: 's1', index: 1 }],
    ['body below the last leaf', { x: 50, y: 125 }, { parentId: 's1', index: 2 }],
    ['body above the first leaf', { x: 50, y: 35 }, { parentId: 's1', index: 0 }],
    ['row Section: left half of a leaf → before', { x: 20, y: 190 }, { parentId: 's2', index: 0 }],
    ['row Section: right half of a leaf → after', { x: 90, y: 190 }, { parentId: 's2', index: 1 }],
    ['row Section: body gap between leaves', { x: 150, y: 190 }, { parentId: 's2', index: 1 }],
    ['row Section: body after the last leaf', { x: 350, y: 190 }, { parentId: 's2', index: 2 }],
    ['empty Section body', { x: 50, y: 270 }, { parentId: 's3', index: 0 }],
    ['upper half of a Section header → before it', { x: 50, y: 142 }, { parentId: null, index: 1 }],
    ['lower half of a Section header → after it', { x: 50, y: 158 }, { parentId: null, index: 2 }],
    ['root gap between Sections', { x: 50, y: 135 }, { parentId: null, index: 1 }],
    ['root gap below the last Section', { x: 50, y: 305 }, { parentId: null, index: 3 }],
  ])('%s', (_name, point, slot) => {
    expect(slotForPoint(doc, point, zones)).toEqual(slot);
  });

  it('nothing under the pointer → null', () => {
    expect(slotForPoint(doc, { x: 500, y: 500 }, zones)).toBeNull();
  });

  it('a zone for a node that no longer exists → null', () => {
    const stale = [zone({ kind: 'leaf', id: 'gone' }, box(0, 0, 10, 10))];
    expect(slotForPoint(doc, { x: 5, y: 5 }, stale)).toBeNull();
  });
});

describe('keyboard slot stepping (P6-D7)', () => {
  it.each([
    ['ArrowDown', 1],
    ['ArrowRight', 1],
    ['ArrowUp', -1],
    ['ArrowLeft', -1],
    ['KeyA', null],
  ])('%s → %s', (code, step) => {
    expect(keyStep(code)).toBe(step);
  });

  it('steps and clamps at both ends', () => {
    expect(stepSlot(0, 3, 1)).toEqual({ index: 1, atEdge: false });
    expect(stepSlot(2, 3, 1)).toEqual({ index: 2, atEdge: true });
    expect(stepSlot(0, 3, -1)).toEqual({ index: 0, atEdge: true });
  });
});

describe('announcements (SPEC §8.4, P6-D6)', () => {
  it('describes positions 1-based', () => {
    expect(describePlacement(doc, { parentId: 's2', index: 0 })).toBe('Section 2, position 1');
    expect(describePlacement(doc, { parentId: null, index: 2 })).toBe('position 3 on the page');
  });

  it('builds the move, add, invalid, cancel and change messages', () => {
    const plan = { kind: 'move', id: 'h1', placement: { parentId: 's2', index: 0 }, noop: false };
    expect(messages.dropped(doc, 'Heading: Welcome', plan as never)).toBe(
      'Heading: Welcome moved to Section 2, position 1.',
    );
    expect(
      messages.dropped(doc, 'Heading', {
        kind: 'add',
        type: 'heading',
        placement: { parentId: 's3', index: 0 },
      }),
    ).toBe('Heading added to Section 3, position 1.');
    expect(messages.dropped(doc, 'Heading: Welcome', { ...plan, noop: true } as never)).toBe(
      'Heading: Welcome returned to its original position.',
    );
    expect(messages.notAllowed('Section 1')).toBe('Section 1 cannot be dropped here.');
    expect(messages.rejected('Section 1')).toBe(
      'Section 1 cannot be dropped here. Nothing changed.',
    );
    expect(messages.cancelled('Heading: Welcome')).toBe(
      'Move cancelled. Heading: Welcome stays where it was.',
    );
    expect(messages.pageChanged()).toBe('The page changed during the move. Nothing was moved.');
    expect(messages.edge(1)).toBe('At the end of the page.');
    expect(messages.edge(-1)).toBe('At the start of the page.');
  });

  it('describes the prospective position while moving', () => {
    expect(
      messages.over(doc, 'Heading: Welcome', {
        kind: 'move',
        id: 'h1',
        placement: { parentId: 's3', index: 0 },
        noop: false,
      }),
    ).toBe('Heading: Welcome, Section 3, position 1.');
    expect(
      messages.over(doc, 'Heading: Welcome', {
        kind: 'move',
        id: 'h1',
        placement: { parentId: 's1', index: 0 },
        noop: true,
      }),
    ).toBe('Heading: Welcome, current position.');
  });
});
