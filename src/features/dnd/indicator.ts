import { getNode } from '@/core/model/queries';
import type { NodeId, PageDocument } from '@/core/model/schema';
import type { DragPreview } from './dragController';

/** Where the insertion indicator is drawn for the current preview (P6-D3). */
export type Indicator =
  | { kind: 'edge'; nodeId: NodeId; edge: 'before' | 'after'; axis: 'x' | 'y' }
  | { kind: 'inside'; sectionId: NodeId }
  | { kind: 'gap'; index: number }
  | null;

export function indicatorFor(doc: PageDocument, preview: DragPreview | null): Indicator {
  if (!preview?.plan || !preview.slot) return null;
  const { parentId, index } = preview.slot;
  if (parentId === null) return { kind: 'gap', index };
  const section = getNode(doc, parentId);
  if (section?.type !== 'section') return null;
  if (section.children.length === 0) return { kind: 'inside', sectionId: section.id };
  const axis = section.props.direction === 'row' ? 'x' : 'y';
  const before = section.children[index];
  if (before !== undefined) return { kind: 'edge', nodeId: before, edge: 'before', axis };
  const last = section.children[section.children.length - 1];
  return last === undefined ? null : { kind: 'edge', nodeId: last, edge: 'after', axis };
}
