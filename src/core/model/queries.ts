import type { Node, NodeId, PageDocument } from './schema';

/**
 * Own-property lookup only: IDs such as `constructor` or `__proto__` must never
 * resolve to inherited Object.prototype members.
 */
export function getNode(doc: PageDocument, id: NodeId): Node | undefined {
  return Object.hasOwn(doc.nodes, id) ? doc.nodes[id] : undefined;
}

export type Location = { parentId: NodeId | null; index: number };

/** Where a node is referenced: the root (parentId null) or a Section's children. */
export function locate(doc: PageDocument, id: NodeId): Location | undefined {
  const rootIndex = doc.rootIds.indexOf(id);
  if (rootIndex !== -1) return { parentId: null, index: rootIndex };
  for (const sectionId of doc.rootIds) {
    const section = getNode(doc, sectionId);
    if (section?.type !== 'section') continue;
    const index = section.children.indexOf(id);
    if (index !== -1) return { parentId: sectionId, index };
  }
  return undefined;
}
