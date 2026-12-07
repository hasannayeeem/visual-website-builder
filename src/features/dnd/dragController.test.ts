import { beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDoc, sequentialIds } from '@/core/model/__fixtures__/builders';
import type { DragSource } from '@/core/model/drop';
import { updateNodeProps } from '@/core/model/operations';
import { createEditorStore, type EditorStore } from '@/state/editorStore';
import { createDragController, type DragController, type DragPreview } from './dragController';
import type { Box, MeasuredZone } from './hitTest';

/** s1: [h1, t1]; s2: [b1]; s3: [] */
const doc = buildDoc([
  {
    id: 's1',
    children: [
      { id: 'h1', type: 'heading' },
      { id: 't1', type: 'text' },
    ],
  },
  { id: 's2', children: [{ id: 'b1', type: 'button' }] },
  { id: 's3' },
]);

const box = (top: number, bottom: number): Box => ({ left: 0, top, right: 100, bottom });
/** Column layout: s1 body 10–90 (h1 20–40, t1 60–80), gap 90–100, s2 body 100–150 (b1 110–140). */
const zones: MeasuredZone[] = [
  { zone: { kind: 'section-body', sectionId: 's1' }, rect: box(10, 90) },
  { zone: { kind: 'leaf', id: 'h1' }, rect: box(20, 40) },
  { zone: { kind: 'leaf', id: 't1' }, rect: box(60, 80) },
  { zone: { kind: 'root-gap', index: 1 }, rect: box(90, 100) },
  { zone: { kind: 'section-body', sectionId: 's2' }, rect: box(100, 150) },
  { zone: { kind: 'leaf', id: 'b1' }, rect: box(110, 140) },
];

let store: EditorStore;
let controller: DragController;
let announcements: string[];
let previews: (DragPreview | null)[];
let dragging: boolean[];
let focus: string[];
let measure: () => MeasuredZone[];

const children = (id: string) => {
  const n = store.getState().history.present.nodes[id];
  return n?.type === 'section' ? n.children : [];
};
const pastLength = () => store.getState().history.past.length;
const node = (id: string): DragSource => ({ kind: 'node', id });

beforeEach(() => {
  store = createEditorStore({
    ids: sequentialIds('n'),
    clock: { now: () => 0 },
    assertInvariants: true,
    initialDocument: doc,
  });
  announcements = [];
  previews = [];
  dragging = [];
  focus = [];
  measure = () => zones;
  controller = createDragController({
    store,
    measure: () => measure(),
    announce: (text) => announcements.push(text),
    onPreview: (preview) => previews.push(preview),
    onDraggingChange: (value) => dragging.push(value),
    requestFocus: (target) => focus.push(target),
    run: (action) => action(),
  });
});

describe('drag lifecycle (SPEC §8.4)', () => {
  it('start ends a coalescing burst and reports dragging; cleanup reports not dragging', () => {
    store
      .getState()
      .applyEdit((d) => updateNodeProps(d, 'h1', { text: 'A' }), { coalesceKey: 'k' });
    expect(store.getState().history.coalesce).not.toBeNull();
    controller.start(node('h1'), 'keyboard');
    expect(store.getState().history.coalesce).toBeNull();
    expect(controller.isActive()).toBe(true);
    controller.cancel();
    expect(dragging).toEqual([true, false]);
    expect(controller.isActive()).toBe(false);
    expect(previews.at(-1)).toBeNull();
  });

  it('a valid pointer drop is one history entry; the node is selected and its handle focused', () => {
    controller.start(node('h1'), 'pointer', { x: 50, y: 30 });
    controller.pointerMove({ x: 50, y: 135 }); // bottom half of b1 → s2 slot 1
    expect(children('s1')).toEqual(['h1', 't1']); // drag-over never changes the document
    controller.end();
    expect(children('s2')).toEqual(['b1', 'h1']);
    expect(pastLength()).toBe(1);
    expect(store.getState().selection.selectedId).toBe('h1');
    expect(focus).toEqual(['handle']);
    expect(announcements.at(-1)).toBe('Heading: Heading moved to Section 2, position 2.');
    store.getState().undo();
    expect(children('s1')).toEqual(['h1', 't1']); // undo restores in one step
  });

  it('cancel records nothing and announces it', () => {
    controller.start(node('h1'), 'pointer', { x: 50, y: 30 });
    controller.pointerMove({ x: 50, y: 135 });
    controller.cancel();
    expect(children('s1')).toEqual(['h1', 't1']);
    expect(pastLength()).toBe(0);
    expect(announcements.at(-1)).toBe('Move cancelled. Heading: Heading stays where it was.');
  });

  it('a no-op drop (onto itself) changes nothing, not even the selection', () => {
    controller.start(node('h1'), 'pointer', { x: 50, y: 30 });
    controller.end();
    expect(pastLength()).toBe(0);
    expect(store.getState().selection.selectedId).toBeNull();
    expect(announcements.at(-1)).toBe('Heading: Heading returned to its original position.');
  });

  it('an invalid drop (leaf in a root gap) changes nothing and says so', () => {
    controller.start(node('h1'), 'pointer', { x: 50, y: 30 });
    controller.pointerMove({ x: 50, y: 95 });
    expect(previews.at(-1)).toMatchObject({ plan: null });
    controller.end();
    expect(pastLength()).toBe(0);
    expect(announcements.at(-1)).toBe('Heading: Heading cannot be dropped here. Nothing changed.');
  });

  it('a drop outside every zone is invalid (no nearest-target redirect)', () => {
    controller.start(node('h1'), 'pointer', { x: 50, y: 30 });
    controller.pointerMove({ x: 500, y: 135 });
    controller.end();
    expect(pastLength()).toBe(0);
  });

  it('crossing the midpoint of the same leaf updates the preview (before ↔ after)', () => {
    controller.start(node('h1'), 'pointer', { x: 50, y: 30 });
    controller.pointerMove({ x: 50, y: 115 }); // top half of b1
    expect(previews.at(-1)?.slot).toEqual({ parentId: 's2', index: 0 });
    controller.pointerMove({ x: 50, y: 135 }); // bottom half of b1, same zone
    expect(previews.at(-1)?.slot).toEqual({ parentId: 's2', index: 1 });
  });

  it('the drop is recomputed from the final pointer and the latest geometry', () => {
    controller.start(node('h1'), 'pointer', { x: 50, y: 30 });
    controller.pointerMove({ x: 50, y: 135 }); // preview says s2 slot 1
    // Layout changed under a still pointer: b1 now spans 120–160, so y=135 is its top half.
    measure = () =>
      zones.map((z) =>
        z.zone.kind === 'leaf' && z.zone.id === 'b1' ? { ...z, rect: box(120, 160) } : z,
      );
    controller.end();
    expect(children('s2')).toEqual(['h1', 'b1']);
  });

  it('only redraws the preview when the slot or its validity changes', () => {
    controller.start(node('h1'), 'pointer', { x: 50, y: 30 });
    const count = previews.length;
    controller.pointerMove({ x: 50, y: 131 });
    controller.pointerMove({ x: 50, y: 132 });
    controller.pointerMove({ x: 50, y: 133 });
    expect(previews.length).toBe(count + 1);
  });

  it('snapshot guard: if the document changed during the drag, the drop is rejected', () => {
    controller.start(node('h1'), 'pointer', { x: 50, y: 30 });
    controller.pointerMove({ x: 50, y: 135 });
    store.getState().applyEdit((d) => updateNodeProps(d, 't1', { text: 'changed' }));
    controller.end();
    expect(children('s2')).toEqual(['b1']);
    expect(pastLength()).toBe(1); // only the outside edit
    expect(announcements.at(-1)).toBe('The page changed during the move. Nothing was moved.');
    expect(controller.isActive()).toBe(false);
  });

  it('the dragged node disappearing mid-drag is rejected and cleaned up', () => {
    controller.start(node('h1'), 'keyboard');
    store.getState().loadDocument(buildDoc([{ id: 'x1' }]));
    controller.end();
    expect(controller.isActive()).toBe(false);
    expect(dragging.at(-1)).toBe(false);
  });

  it('an unexpected exception still cleans up (and reaches the error boundary via run)', () => {
    const boom = new Error('boom');
    const failing = createDragController({
      store,
      measure: () => zones,
      announce: () => {},
      onPreview: () => {},
      onDraggingChange: (value) => dragging.push(value),
      requestFocus: () => {},
      run: () => {
        throw boom;
      },
    });
    failing.start(node('h1'), 'pointer', { x: 50, y: 30 });
    failing.pointerMove({ x: 50, y: 135 });
    expect(() => failing.end()).toThrow(boom);
    expect(failing.isActive()).toBe(false);
    expect(dragging.at(-1)).toBe(false);
  });

  it('dispose ends an active drag without changing anything or announcing', () => {
    controller.start(node('h1'), 'pointer', { x: 50, y: 30 });
    const said = announcements.length;
    controller.dispose();
    expect(controller.isActive()).toBe(false);
    expect(announcements.length).toBe(said);
    expect(pastLength()).toBe(0);
  });

  it('ignores moves, steps and ends without an active drag', () => {
    controller.pointerMove({ x: 1, y: 1 });
    expect(controller.keyboardStep(1)).toBe(false);
    controller.end();
    controller.cancel();
    expect(previews).toEqual([]);
    expect(pastLength()).toBe(0);
  });
});

describe('keyboard drags (P6-D7)', () => {
  it('start at the current position; steps announce positions; drop moves once', () => {
    controller.start(node('t1'), 'keyboard');
    expect(announcements).toEqual(['Picked up Text: Text.', 'Text: Text, current position.']);
    expect(controller.keyboardStep(1)).toBe(true); // s1 slot 2 is the merged current position → next is s2:0
    expect(announcements.at(-1)).toBe('Text: Text, Section 2, position 1.');
    controller.keyboardStep(1); // s2:1
    controller.keyboardStep(1); // s3:0 (empty Section reachable)
    expect(announcements.at(-1)).toBe('Text: Text, Section 3, position 1.');
    controller.end();
    expect(children('s3')).toEqual(['t1']);
    expect(pastLength()).toBe(1);
    expect(focus).toEqual(['handle']);
  });

  it('clamps at the ends and announces it', () => {
    controller.start(node('h1'), 'keyboard');
    controller.keyboardStep(-1);
    expect(announcements.at(-1)).toBe('At the start of the page.');
    controller.end(); // still at the current position → no-op
    expect(pastLength()).toBe(0);
  });

  it('reorders root Sections (US-4 swap)', () => {
    controller.start(node('s2'), 'keyboard');
    controller.keyboardStep(-1);
    controller.end();
    expect(store.getState().history.present.rootIds).toEqual(['s2', 's1', 's3']);
    expect(announcements.at(-1)).toBe('Section 2 moved to position 1 on the page.');
  });

  it('a keyboard drop ignores the pointer geometry entirely', () => {
    measure = () => {
      throw new Error('keyboard drags must not measure');
    };
    controller.start(node('h1'), 'keyboard');
    controller.keyboardStep(1);
    controller.end();
    expect(children('s1')).toEqual(['t1', 'h1']);
  });
});

describe('library drags (FR-2)', () => {
  it('adds at the drop position, selects it and focuses its select target', () => {
    controller.start({ kind: 'library', type: 'text' }, 'pointer', { x: 50, y: 30 });
    controller.pointerMove({ x: 50, y: 115 }); // top half of b1 → s2 slot 0
    controller.end();
    const added = children('s2')[0];
    expect(children('s2')).toHaveLength(2);
    expect(store.getState().selection.selectedId).toBe(added);
    expect(focus).toEqual(['select']);
    expect(announcements.at(-1)).toBe('Text added to Section 2, position 1.');
  });

  it('a library leaf in a root gap is rejected', () => {
    controller.start({ kind: 'library', type: 'text' }, 'pointer', { x: 50, y: 30 });
    controller.pointerMove({ x: 50, y: 95 });
    controller.end();
    expect(pastLength()).toBe(0);
  });
});

it('the controller is created without side effects', () => {
  const spy = vi.fn();
  createDragController({
    store,
    measure: spy,
    announce: spy,
    onPreview: spy,
    onDraggingChange: spy,
    requestFocus: spy,
    run: spy,
  });
  expect(spy).not.toHaveBeenCalled();
});
