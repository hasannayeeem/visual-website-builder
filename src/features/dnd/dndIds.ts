import { COMPONENT_TYPES, type ComponentType } from '@/core/components/types';
import type { DragSource } from '@/core/model/drop';
import type { NodeId } from '@/core/model/schema';

/**
 * Draggable and drop-zone identifiers (SPEC §8.1). Node IDs cannot contain ":" (SPEC §3.1),
 * so prefixed IDs never collide with node IDs.
 */

const LIBRARY_PREFIX = 'library:';

export const libraryDraggableId = (type: ComponentType): string => `${LIBRARY_PREFIX}${type}`;

const isComponentType = (value: string): value is ComponentType =>
  (COMPONENT_TYPES as readonly string[]).includes(value);

/** Canvas nodes use their NodeId; library items use `library:<type>`. */
export function sourceFromDraggableId(id: string | number): DragSource | null {
  if (typeof id !== 'string') return null;
  if (!id.startsWith(LIBRARY_PREFIX)) return { kind: 'node', id };
  const type = id.slice(LIBRARY_PREFIX.length);
  return isComponentType(type) ? { kind: 'library', type } : null;
}

export type DropZone =
  | { kind: 'leaf'; id: NodeId }
  | { kind: 'section-body'; sectionId: NodeId }
  | { kind: 'section-header'; sectionId: NodeId }
  | { kind: 'root-gap'; index: number };

/** The DOM attribute that marks drop zones for hit-testing (P6-D8). */
export const DROP_ZONE_ATTRIBUTE = 'data-drop-zone';

export function zoneKey(zone: DropZone): string {
  switch (zone.kind) {
    case 'leaf':
      return `leaf:${zone.id}`;
    case 'section-body':
    case 'section-header':
      return `${zone.kind}:${zone.sectionId}`;
    case 'root-gap':
      return `root-gap:${zone.index}`;
  }
}

export function parseZoneKey(key: string): DropZone | null {
  const separator = key.indexOf(':');
  if (separator <= 0) return null;
  const kind = key.slice(0, separator);
  const value = key.slice(separator + 1);
  if (value === '') return null;
  switch (kind) {
    case 'leaf':
      return { kind, id: value };
    case 'section-body':
    case 'section-header':
      return { kind, sectionId: value };
    case 'root-gap':
      return /^\d+$/.test(value) ? { kind, index: Number(value) } : null;
    default:
      return null;
  }
}
