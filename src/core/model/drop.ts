import type { ComponentType } from '../components/types';
import type { IdGenerator } from '../ids';
import { addNode, moveNode } from './operations';
import type { Placement } from './placement';
import { getNode, locate } from './queries';
import type { NodeId, PageDocument } from './schema';

/**
 * Drag and drop resolution (SPEC §8.2–§8.3, approved P6-D1 and P6-D7). A separate module
 * from placement.ts because it dry-runs operations.ts, which itself imports placement.ts.
 */

export type DragSource = { kind: 'node'; id: NodeId } | { kind: 'library'; type: ComponentType };

/** An insertion slot in the *current* list (before the dragged node is removed). */
export type DropSlot = { parentId: NodeId | null; index: number };

export type DropPlan =
  | { kind: 'move'; id: NodeId; placement: Placement; noop: boolean }
  | { kind: 'add'; type: ComponentType; placement: Placement };

/** Deterministic IDs for dry-running addNode; skips IDs already used in the document. */
function probeIds(doc: PageDocument): IdGenerator {
  let counter = 0;
  return {
    next() {
      let id: string;
      do id = `drop-probe-${(counter += 1)}`;
      while (getNode(doc, id));
      return id;
    },
  };
}

/**
 * Turns a slot into a plan, or null when the drop is not allowed. Validity is decided
 * only by dry-running the real operation (moveNode / addNode), so the hierarchy rule
 * (canPlace) and the empty-page rule (D4) are never duplicated. The document is never
 * mutated; the dry-run result is discarded.
 */
export function resolveDrop(
  doc: PageDocument,
  source: DragSource,
  slot: DropSlot | null,
): DropPlan | null {
  if (slot === null || !Number.isInteger(slot.index) || slot.index < 0) return null;

  if (source.kind === 'library') {
    const placement = { parentId: slot.parentId, index: slot.index };
    return addNode(doc, source.type, placement, probeIds(doc)).ok
      ? { kind: 'add', type: source.type, placement }
      : null;
  }

  const location = getNode(doc, source.id) ? locate(doc, source.id) : undefined;
  if (!location) return null;

  if (slot.parentId === location.parentId) {
    // The slots directly before and after the node itself are its current position.
    if (slot.index === location.index || slot.index === location.index + 1) {
      return { kind: 'move', id: source.id, placement: location, noop: true };
    }
  }
  // Pre-removal slot → moveNode's after-removal index.
  const index =
    slot.parentId === location.parentId && slot.index > location.index
      ? slot.index - 1
      : slot.index;
  const placement = { parentId: slot.parentId, index };
  return moveNode(doc, source.id, placement).ok
    ? { kind: 'move', id: source.id, placement, noop: false }
    : null;
}

/** Every slot of the root and of each Section, in document order. */
function allSlots(doc: PageDocument): DropSlot[] {
  const slots: DropSlot[] = [];
  doc.rootIds.forEach((sectionId, rootIndex) => {
    slots.push({ parentId: null, index: rootIndex });
    const section = getNode(doc, sectionId);
    const length = section?.type === 'section' ? section.children.length : 0;
    for (let index = 0; index <= length; index += 1) slots.push({ parentId: sectionId, index });
  });
  slots.push({ parentId: null, index: doc.rootIds.length });
  return slots;
}

/**
 * The keyboard drag stops (P6-D7): every slot resolveDrop accepts, in document order,
 * with the two no-op slots around a dragged node merged into one "current position".
 */
export function dropSlots(doc: PageDocument, source: DragSource): DropSlot[] {
  let sawCurrentPosition = false;
  return allSlots(doc).filter((slot) => {
    const plan = resolveDrop(doc, source, slot);
    if (plan === null) return false;
    if (plan.kind === 'move' && plan.noop) {
      if (sawCurrentPosition) return false;
      sawCurrentPosition = true;
    }
    return true;
  });
}
