import { isLeafType, type ComponentType } from '../components/types';
import { getNode } from './queries';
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
