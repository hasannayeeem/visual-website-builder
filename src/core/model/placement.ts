import { isLeafType, type ComponentType } from '../components/types';
import { getNode, locate } from './queries';
import type { NodeId, PageDocument } from './schema';

/** Target position: `parentId: null` is the root (SPEC §3.4). */
export type Placement = { parentId: NodeId | null; index: number };

/**
 * The single hierarchy rule (SPEC §3.4, ADR-009), shared by operations, DnD and
 * move buttons: Sections only at the root, leaves only inside a Section.
 * The index may equal the target list length (append).
 */
export function canPlace(
  doc: PageDocument,
  nodeType: ComponentType,
  placement: Placement,
): boolean {
  const { parentId, index } = placement;
  if (!Number.isInteger(index) || index < 0) return false;

  if (!isLeafType(nodeType)) return parentId === null && index <= doc.rootIds.length;
  if (parentId === null) return false;

  const parent = getNode(doc, parentId);
  return parent?.type === 'section' && index <= parent.children.length;
}

const childCount = (doc: PageDocument, sectionId: NodeId): number => {
  const section = getNode(doc, sectionId);
  return section?.type === 'section' ? section.children.length : 0;
};

/**
 * Click-to-add placement (SPEC §8.5). A leaf goes after the selected leaf, at the end
 * of the selected Section, else at the end of the last Section; with no Sections it is
 * placed at the root, where addNode creates a Section around it (D4). A Section goes
 * after the selected (or containing) Section, else at the end of the root.
 */
export function clickAddPlacement(
  doc: PageDocument,
  type: ComponentType,
  selectedId: NodeId | null,
): Placement {
  const selected = selectedId === null ? undefined : getNode(doc, selectedId);
  const location = selected && selectedId !== null ? locate(doc, selectedId) : undefined;

  if (!isLeafType(type)) {
    if (selected && location) {
      const sectionId = location.parentId ?? selected.id;
      return { parentId: null, index: doc.rootIds.indexOf(sectionId) + 1 };
    }
    return { parentId: null, index: doc.rootIds.length };
  }

  if (selected?.type === 'section') {
    return { parentId: selected.id, index: selected.children.length };
  }
  if (selected && location && location.parentId !== null) {
    return { parentId: location.parentId, index: location.index + 1 };
  }
  const lastSection = doc.rootIds[doc.rootIds.length - 1];
  return lastSection === undefined
    ? { parentId: null, index: 0 }
    : { parentId: lastSection, index: childCount(doc, lastSection) };
}

/**
 * Move up/down by one step (SPEC §8.5), or null when no move is possible. Indices follow
 * moveNode semantics (the target list after removal). A leaf at the edge of its Section
 * crosses into the end of the previous, or the start of the next, Section.
 */
export function adjacentPlacement(
  doc: PageDocument,
  id: NodeId,
  direction: 'up' | 'down',
): Placement | null {
  const location = getNode(doc, id) ? locate(doc, id) : undefined;
  if (!location) return null;
  const step = direction === 'up' ? -1 : 1;

  if (location.parentId === null) {
    const index = location.index + step;
    return index < 0 || index >= doc.rootIds.length ? null : { parentId: null, index };
  }

  const length = childCount(doc, location.parentId);
  const index = location.index + step;
  if (index >= 0 && index < length) return { parentId: location.parentId, index };

  const sectionIndex = doc.rootIds.indexOf(location.parentId);
  const neighbour = doc.rootIds[sectionIndex + step];
  if (neighbour === undefined) return null;
  return { parentId: neighbour, index: direction === 'up' ? childCount(doc, neighbour) : 0 };
}
