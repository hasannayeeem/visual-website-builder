import type { DropSlot } from '@/core/model/drop';
import { getNode, locate } from '@/core/model/queries';
import type { PageDocument } from '@/core/model/schema';
import type { DropZone } from './dndIds';

/** Pure pointer targeting (SPEC §8.3, approved P6-D8). Coordinates are client pixels. */

export type Point = { x: number; y: number };
export type Box = { left: number; top: number; right: number; bottom: number };
export type MeasuredZone = { zone: DropZone; rect: Box };

const contains = (rect: Box, point: Point) =>
  point.x >= rect.left && point.x <= rect.right && point.y >= rect.top && point.y <= rect.bottom;

const area = (rect: Box) => (rect.right - rect.left) * (rect.bottom - rect.top);

/** Tie-break for equal areas: the more deeply nested kind wins. */
const DEPTH: Record<DropZone['kind'], number> = {
  leaf: 3,
  'section-body': 2,
  'section-header': 2,
  'root-gap': 1,
};

/**
 * The innermost zone under the pointer: the smallest containing rect. Nothing under the
 * pointer → null. There is deliberately no nearest-zone fallback, so an invalid position
 * is never redirected to a nearby valid one.
 */
export function innermostZone(point: Point, zones: readonly MeasuredZone[]): MeasuredZone | null {
  let best: MeasuredZone | null = null;
  for (const candidate of zones) {
    if (!contains(candidate.rect, point)) continue;
    if (
      best === null ||
      area(candidate.rect) < area(best.rect) ||
      (area(candidate.rect) === area(best.rect) &&
        DEPTH[candidate.zone.kind] > DEPTH[best.zone.kind])
    ) {
      best = candidate;
    }
  }
  return best;
}

const isRow = (doc: PageDocument, sectionId: string) => {
  const section = getNode(doc, sectionId);
  return section?.type === 'section' && section.props.direction === 'row';
};

const midX = (rect: Box) => (rect.left + rect.right) / 2;
const midY = (rect: Box) => (rect.top + rect.bottom) / 2;

/** Is the pointer past this item in reading order (column: by y; row: by line, then x)? */
const isPast = (point: Point, rect: Box, row: boolean) =>
  row
    ? point.y > rect.bottom || (point.y >= rect.top && point.x > midX(rect))
    : point.y > midY(rect);

/**
 * Maps the innermost zone under the pointer to an insertion slot in the current document
 * (pre-removal indices). Whether that slot is allowed is decided only by resolveDrop.
 */
export function slotForPoint(
  doc: PageDocument,
  point: Point,
  zones: readonly MeasuredZone[],
): DropSlot | null {
  const hit = innermostZone(point, zones);
  if (!hit) return null;
  const { zone, rect } = hit;

  switch (zone.kind) {
    case 'leaf': {
      const location = getNode(doc, zone.id) ? locate(doc, zone.id) : undefined;
      if (!location || location.parentId === null) return null;
      const after = isPast(point, rect, isRow(doc, location.parentId));
      return { parentId: location.parentId, index: location.index + (after ? 1 : 0) };
    }
    case 'section-body': {
      const section = getNode(doc, zone.sectionId);
      if (section?.type !== 'section') return null;
      const row = isRow(doc, section.id);
      const rects = new Map(
        zones.flatMap((z) => (z.zone.kind === 'leaf' ? [[z.zone.id, z.rect] as const] : [])),
      );
      const index = section.children.filter((childId) => {
        const childRect = rects.get(childId);
        return childRect !== undefined && isPast(point, childRect, row);
      }).length;
      return { parentId: section.id, index };
    }
    case 'section-header': {
      const index = doc.rootIds.indexOf(zone.sectionId);
      if (index < 0) return null;
      return { parentId: null, index: index + (point.y > midY(rect) ? 1 : 0) };
    }
    case 'root-gap':
      return zone.index <= doc.rootIds.length ? { parentId: null, index: zone.index } : null;
  }
}
