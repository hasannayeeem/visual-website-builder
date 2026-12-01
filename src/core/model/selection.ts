import { getNode, locate } from './queries';
import type { NodeId, PageDocument } from './schema';

/**
 * Keeps a selection valid across a document change (SPEC §5.2, PRD US-3).
 * If the selected node no longer exists, falls back to the nearest surviving
 * next sibling → previous sibling → parent Section → null, using the node's
 * position in the previous document.
 */
export function repairSelection(
  prev: PageDocument,
  next: PageDocument,
  selectedId: NodeId | null,
): NodeId | null {
  if (selectedId === null || getNode(next, selectedId)) return selectedId;

  const location = locate(prev, selectedId);
  if (!location) return null;

  const parent = location.parentId === null ? undefined : getNode(prev, location.parentId);
  const siblings = parent?.type === 'section' ? parent.children : prev.rootIds;
  const exists = (id: NodeId) => getNode(next, id) !== undefined;

  const following = siblings.slice(location.index + 1).find(exists);
  if (following !== undefined) return following;

  const preceding = siblings.slice(0, location.index).reverse().find(exists);
  if (preceding !== undefined) return preceding;

  return location.parentId !== null && exists(location.parentId) ? location.parentId : null;
}
