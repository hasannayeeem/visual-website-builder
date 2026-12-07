import type { DropPlan } from '@/core/model/drop';
import type { Placement } from '@/core/model/placement';
import type { PageDocument } from '@/core/model/schema';

/** Screen-reader text for drag and drop (SPEC §8.4, approved P6-D6). Positions are 1-based. */

export const DRAG_INSTRUCTIONS =
  'To move this item, press Space or Enter to pick it up. Use the arrow keys to choose a position, then press Space or Enter to drop it, or Escape to cancel.';

export function describePlacement(doc: PageDocument, placement: Placement): string {
  if (placement.parentId === null) return `position ${placement.index + 1} on the page`;
  return `Section ${doc.rootIds.indexOf(placement.parentId) + 1}, position ${placement.index + 1}`;
}

export const messages = {
  pickedUp: (label: string) => `Picked up ${label}.`,
  over: (doc: PageDocument, label: string, plan: DropPlan) =>
    plan.kind === 'move' && plan.noop
      ? `${label}, current position.`
      : `${label}, ${describePlacement(doc, plan.placement)}.`,
  notAllowed: (label: string) => `${label} cannot be dropped here.`,
  dropped: (doc: PageDocument, label: string, plan: DropPlan) => {
    if (plan.kind === 'add') return `${label} added to ${describePlacement(doc, plan.placement)}.`;
    if (plan.noop) return `${label} returned to its original position.`;
    return `${label} moved to ${describePlacement(doc, plan.placement)}.`;
  },
  rejected: (label: string) => `${label} cannot be dropped here. Nothing changed.`,
  cancelled: (label: string) => `Move cancelled. ${label} stays where it was.`,
  pageChanged: () => 'The page changed during the move. Nothing was moved.',
  edge: (step: -1 | 1) => (step === 1 ? 'At the end of the page.' : 'At the start of the page.'),
};
