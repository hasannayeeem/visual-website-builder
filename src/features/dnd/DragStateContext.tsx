'use client';

import { createContext, useContext } from 'react';
import type { DragPreview } from './dragController';
import type { Indicator } from './indicator';

/**
 * One-shot guard so the click that can follow a library drag (e.g. released over the same
 * button after Esc) never triggers click-to-add (P6-D5). Any later pointerdown or keydown
 * clears it, so a genuine click or Enter/Space is never swallowed.
 */
export type ClickGuard = {
  mark(key: string): void;
  consume(key: string): boolean;
  clear(): void;
};

export function createClickGuard(): ClickGuard {
  let marked: string | null = null;
  return {
    mark: (key) => {
      marked = key;
    },
    consume: (key) => {
      const hit = marked === key;
      marked = null;
      return hit;
    },
    clear: () => {
      marked = null;
    },
  };
}

/** Drag state lives in the feature layer, not the store (P6-D4). */
export type DragState = {
  isDragging: boolean;
  preview: DragPreview | null;
  indicator: Indicator;
  libraryClickGuard: ClickGuard;
};

/** Outside the DnD provider (e.g. component tests) nothing is ever being dragged. */
export const DragStateContext = createContext<DragState>({
  isDragging: false,
  preview: null,
  indicator: null,
  libraryClickGuard: createClickGuard(),
});

export const useDragState = (): DragState => useContext(DragStateContext);

/** True while any drag is active: document-changing controls are disabled (P6-D4). */
export const useIsDragging = (): boolean => useContext(DragStateContext).isDragging;
