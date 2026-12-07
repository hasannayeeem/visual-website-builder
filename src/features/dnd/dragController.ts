import {
  dropSlots,
  resolveDrop,
  type DragSource,
  type DropPlan,
  type DropSlot,
} from '@/core/model/drop';
import { addNode, moveNode } from '@/core/model/operations';
import { getNode } from '@/core/model/queries';
import type { PageDocument } from '@/core/model/schema';
import { registry } from '@/core/registry';
import type { EditorStore } from '@/state/editorStore';
import { nodeLabel } from '../editor/canvas/nodeLabel';
import { messages } from './announcements';
import { slotForPoint, type MeasuredZone, type Point } from './hitTest';
import { stepSlot, type KeyStep } from './keyboardSlots';

export type DragMode = 'pointer' | 'keyboard';

/** What the indicator and overlay show: the slot under consideration and its plan (null = not allowed). */
export type DragPreview = { source: DragSource; slot: DropSlot | null; plan: DropPlan | null };

export type DragControllerDeps = {
  store: EditorStore;
  /** Measures the drop zones now (client coordinates); used for pointer drags only. */
  measure(): MeasuredZone[];
  announce(text: string): void;
  onPreview(preview: DragPreview | null): void;
  onDraggingChange(dragging: boolean): void;
  requestFocus(target: 'select' | 'handle'): void;
  /** Runs a store edit; unexpected exceptions go to the error boundary (P5-D4). */
  run<T>(action: () => T): T | undefined;
};

export type DragController = ReturnType<typeof createDragController>;

type Session = {
  source: DragSource;
  label: string;
  mode: DragMode;
  /** The document at drag start: the drop is rejected if it changed (P6-D4 snapshot guard). */
  startPresent: PageDocument;
  pointer: Point | null;
  keyboard: { slots: DropSlot[]; index: number } | null;
  preview: DragPreview | null;
};

function sourceLabel(doc: PageDocument, source: DragSource): string {
  if (source.kind === 'library') return registry[source.type].label;
  const node = getNode(doc, source.id);
  return node ? nodeLabel(node, doc.rootIds.indexOf(source.id)) : 'Item';
}

const sameSlot = (a: DropSlot | null, b: DropSlot | null) =>
  a === b || (a !== null && b !== null && a.parentId === b.parentId && a.index === b.index);

/**
 * The drag lifecycle (SPEC §8.4, approved P6-D4/D6/D7/D8), framework-free so it is unit
 * tested against the real store. dnd-kit only supplies the sensors and events.
 * - Drag-over never changes the document; the preview is recomputed on every pointer move.
 * - The drop is recomputed from the final pointer and the latest geometry (or the keyboard
 *   slot) and resolved against the current document: one applyEdit, or nothing.
 * - Every exit path (drop, cancel, dispose, exception) clears the session.
 */
export function createDragController(deps: DragControllerDeps) {
  const { store } = deps;
  let session: Session | null = null;

  const present = () => store.getState().history.present;

  const show = (active: Session, slot: DropSlot | null, announce: boolean) => {
    const plan = resolveDrop(present(), active.source, slot);
    const previous = active.preview;
    if (previous && sameSlot(previous.slot, slot) && (previous.plan === null) === (plan === null)) {
      return;
    }
    active.preview = { source: active.source, slot, plan };
    deps.onPreview(active.preview);
    if (announce) {
      deps.announce(
        plan ? messages.over(present(), active.label, plan) : messages.notAllowed(active.label),
      );
    }
  };

  const finish = () => {
    if (!session) return;
    session = null;
    deps.onPreview(null);
    deps.onDraggingChange(false);
  };

  return {
    isActive: () => session !== null,

    start(source: DragSource, mode: DragMode, pointer?: Point) {
      const doc = present();
      store.getState().breakCoalescing(); // SPEC §6.2: drag start breaks coalescing
      const label = sourceLabel(doc, source);
      session = {
        source,
        label,
        mode,
        startPresent: present(),
        pointer: pointer ?? null,
        keyboard: null,
        preview: null,
      };
      deps.onDraggingChange(true);
      deps.announce(messages.pickedUp(label));

      if (mode === 'keyboard') {
        const slots = dropSlots(doc, source);
        const current = slots.findIndex((slot) => {
          const plan = resolveDrop(doc, source, slot);
          return plan?.kind === 'move' && plan.noop;
        });
        session.keyboard = { slots, index: Math.max(current, 0) };
        show(session, slots[session.keyboard.index] ?? null, true);
      } else if (pointer) {
        show(session, slotForPoint(doc, pointer, deps.measure()), false);
      }
    },

    pointerMove(point: Point) {
      if (!session || session.mode !== 'pointer') return;
      session.pointer = point;
      show(session, slotForPoint(present(), point, deps.measure()), true);
    },

    /** Moves a keyboard drag one slot; returns false when there is no keyboard drag. */
    keyboardStep(step: KeyStep): boolean {
      const keyboard = session?.keyboard;
      if (!session || !keyboard) return false;
      const next = stepSlot(keyboard.index, keyboard.slots.length, step);
      if (next.atEdge) {
        deps.announce(messages.edge(step));
        return true;
      }
      keyboard.index = next.index;
      show(session, keyboard.slots[next.index] ?? null, true);
      return true;
    },

    end() {
      const active = session;
      if (!active) return;
      try {
        const doc = present();
        if (doc !== active.startPresent) {
          deps.announce(messages.pageChanged());
          return;
        }
        const slot = active.keyboard
          ? (active.keyboard.slots[active.keyboard.index] ?? null)
          : active.pointer
            ? slotForPoint(doc, active.pointer, deps.measure())
            : null;
        const plan = resolveDrop(doc, active.source, slot);
        if (!plan) {
          deps.announce(messages.rejected(active.label));
          return;
        }
        if (plan.kind === 'move' && plan.noop) {
          deps.announce(messages.dropped(doc, active.label, plan));
          return;
        }
        const nodeId = deps.run(() => {
          if (plan.kind === 'move') {
            const moved = store.getState().applyEdit((d) => moveNode(d, plan.id, plan.placement));
            return moved.ok ? plan.id : null;
          }
          const added = store
            .getState()
            .applyEdit((d, ids) => addNode(d, plan.type, plan.placement, ids));
          return added.ok ? added.value.nodeId : null;
        });
        if (nodeId === undefined) return; // unexpected error: the error boundary takes over
        if (nodeId === null) {
          deps.announce(messages.rejected(active.label));
          return;
        }
        store.getState().select(nodeId);
        deps.requestFocus(plan.kind === 'move' ? 'handle' : 'select');
        deps.announce(messages.dropped(doc, active.label, plan));
      } finally {
        finish();
      }
    },

    cancel() {
      if (!session) return;
      deps.announce(messages.cancelled(session.label));
      finish();
    },

    /** Ends any drag silently (unmount); never changes the document. */
    dispose: finish,
  };
}
