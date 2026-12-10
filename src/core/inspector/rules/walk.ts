import { getNode } from '../../model/queries';
import type { LeafNode, Node, PageDocument, SectionNode } from '../../model/schema';

/** Every node in document order: each Section, then its children (SPEC §3.2). */
export function nodesInOrder(doc: PageDocument): Node[] {
  const result: Node[] = [];
  for (const sectionId of doc.rootIds) {
    const section = getNode(doc, sectionId);
    if (section?.type !== 'section') continue;
    result.push(section);
    for (const childId of section.children) {
      const child = getNode(doc, childId);
      if (child) result.push(child);
    }
  }
  return result;
}

export const sections = (doc: PageDocument): SectionNode[] =>
  nodesInOrder(doc).filter((node): node is SectionNode => node.type === 'section');

export const leaves = (doc: PageDocument): LeafNode[] =>
  nodesInOrder(doc).filter((node): node is LeafNode => node.type !== 'section');

export const isBlank = (value: string): boolean => value.trim().length === 0;

/** Length in characters (code points) after trimming (P9-D5). */
export const charLength = (value: string): number => [...value.trim()].length;
