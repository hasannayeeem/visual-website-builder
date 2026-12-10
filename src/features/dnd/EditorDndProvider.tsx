'use client';

import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragCancelEvent,
  type DragEndEvent,
  type DragStartEvent,
  type KeyboardCoordinateGetter,
} from '@dnd-kit/core';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useEditor, useEditorStore, useFocusRequest } from '../editor/EditorProvider';
import { useEditAction } from '../editor/useEditAction';
import { DRAG_INSTRUCTIONS } from './announcements';
import { DROP_ZONE_ATTRIBUTE, parseZoneKey, sourceFromDraggableId } from './dndIds';
import { createDragController, type DragPreview } from './dragController';
import { DragPreviewChip } from './DragPreviewChip';
import { createClickGuard, DragStateContext, type DragState } from './DragStateContext';
import type { MeasuredZone } from './hitTest';
import { indicatorFor } from './indicator';
import { keyStep } from './keyboardSlots';

/** Targeting is ours (P6-D8): dnd-kit's `over` is never used. */
const noCollisions: CollisionDetection = () => [];

/** dnd-kit's own announcements are replaced by ours (live region below). */
const silent = {
  onDragStart: () => undefined,
  onDragOver: () => undefined,
  onDragEnd: () => undefined,
  onDragCancel: () => undefined,
};

/** Tab cancels instead of dropping, so leaving the handle never moves anything. */
const keyboardCodes = {
  start: ['Space', 'Enter'],
  cancel: ['Escape', 'Tab'],
  end: ['Space', 'Enter'],
};

const visuallyHidden = {
  position: 'absolute',
  width: 1,
  height: 1,
  margin: -1,
  padding: 0,
  overflow: 'hidden',
  clip: 'rect(0 0 0 0)',
  whiteSpace: 'nowrap',
  border: 0,
} as const;

function measureZones(): MeasuredZone[] {
  const zones: MeasuredZone[] = [];
  document.querySelectorAll<HTMLElement>(`[${DROP_ZONE_ATTRIBUTE}]`).forEach((element) => {
    const zone = parseZoneKey(element.getAttribute(DROP_ZONE_ATTRIBUTE) ?? '');
    if (!zone) return;
    const { left, top, right, bottom } = element.getBoundingClientRect();
    zones.push({ zone, rect: { left, top, right, bottom } });
  });
  return zones;
}

const scrollIndicatorIntoView = () =>
  requestAnimationFrame(() =>
    document
      .querySelector<HTMLElement>('[data-drop-indicator]')
      ?.scrollIntoView?.({ block: 'nearest' }),
  );

/**
 * Drag and drop for the editor (SPEC §8, approved P6-D1…D8). dnd-kit supplies the
 * sensors, activation and overlay; targeting, validity and the drop itself are handled
 * by the drag controller against the core rules.
 */
export function EditorDndProvider({ children }: { children: ReactNode }) {
  const store = useEditorStore();
  const focus = useFocusRequest();
  const run = useEditAction();
  const [isDragging, setDragging] = useState(false);
  const [preview, setPreview] = useState<DragPreview | null>(null);
  const [overlayLabel, setOverlayLabel] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [libraryClickGuard] = useState(createClickGuard);

  const [controller] = useState(() =>
    createDragController({
      store,
      measure: measureZones,
      announce: setAnnouncement,
      onPreview: setPreview,
      onDraggingChange: setDragging,
      requestFocus: (target) => focus.request(target),
      run: (action) => run(action),
    }),
  );
  // Cleanup on unmount (P6-D4): never leaves a drag half-finished.
  useEffect(() => () => controller.dispose(), [controller]);

  // Any genuine pointer or key press clears the library click guard (P6-D5).
  useEffect(() => {
    const clear = () => libraryClickGuard.clear();
    window.addEventListener('pointerdown', clear, true);
    window.addEventListener('keydown', clear, true);
    return () => {
      window.removeEventListener('pointerdown', clear, true);
      window.removeEventListener('keydown', clear, true);
    };
  }, [libraryClickGuard]);

  // Pointer drags: track the real pointer, and re-test after scrolling (P6-D8, refinement 2).
  const pointerCleanup = useRef<(() => void) | null>(null);
  const stopPointerTracking = () => {
    pointerCleanup.current?.();
    pointerCleanup.current = null;
  };
  useEffect(() => stopPointerTracking, []);

  const coordinateGetter = useMemo<KeyboardCoordinateGetter>(
    () => (event) => {
      const step = keyStep(event.code);
      if (step === null) return undefined;
      event.preventDefault();
      if (controller.keyboardStep(step)) scrollIndicatorIntoView();
      return undefined; // the overlay is not used for keyboard drags
    },
    [controller],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter, keyboardCodes }),
  );

  const onDragStart = ({ active, activatorEvent }: DragStartEvent) => {
    const source = sourceFromDraggableId(active.id);
    if (!source) return;
    if (activatorEvent instanceof KeyboardEvent) {
      controller.start(source, 'keyboard');
      scrollIndicatorIntoView();
      return;
    }
    const start =
      activatorEvent instanceof PointerEvent || activatorEvent instanceof MouseEvent
        ? { x: activatorEvent.clientX, y: activatorEvent.clientY }
        : undefined;
    controller.start(source, 'pointer', start);
    setOverlayLabel(
      active.data.current && typeof active.data.current.label === 'string'
        ? active.data.current.label
        : null,
    );
    let last = start;
    const onMove = (event: PointerEvent) => {
      last = { x: event.clientX, y: event.clientY };
      controller.pointerMove(last);
    };
    const onScroll = () => {
      if (last) controller.pointerMove(last);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('scroll', onScroll, true);
    pointerCleanup.current = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('scroll', onScroll, true);
    };
  };

  const finishLibraryDrag = (id: string | number) => {
    if (sourceFromDraggableId(id)?.kind === 'library') libraryClickGuard.mark(String(id));
  };

  const onDragEnd = ({ active }: DragEndEvent) => {
    stopPointerTracking();
    setOverlayLabel(null);
    finishLibraryDrag(active.id);
    controller.end();
  };

  const onDragCancel = ({ active }: DragCancelEvent) => {
    stopPointerTracking();
    setOverlayLabel(null);
    finishLibraryDrag(active.id);
    controller.cancel();
  };

  // The indicator needs the document only while a drag preview exists (`indicatorFor` returns
  // null otherwise). Subscribing to it at all times changed the drag context and re-rendered
  // DndContext, and with it every drag handle, on each ordinary edit (P10, NFR-1/NFR-2).
  const present = useEditor((s) => (preview?.plan && preview.slot ? s.history.present : null));
  const indicator = useMemo(
    () => (present ? indicatorFor(present, preview) : null),
    [present, preview],
  );
  const state = useMemo<DragState>(
    () => ({ isDragging, preview, indicator, libraryClickGuard }),
    [isDragging, preview, indicator, libraryClickGuard],
  );

  return (
    <DragStateContext.Provider value={state}>
      <DndContext
        sensors={sensors}
        collisionDetection={noCollisions}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onDragCancel={onDragCancel}
        accessibility={{
          announcements: silent,
          screenReaderInstructions: { draggable: DRAG_INSTRUCTIONS },
          restoreFocus: false,
        }}
      >
        {children}
        <DragOverlay dropAnimation={null}>
          {overlayLabel !== null && (
            <DragPreviewChip label={overlayLabel} allowed={preview?.plan != null} />
          )}
        </DragOverlay>
      </DndContext>
      <div
        aria-live="assertive"
        aria-atomic="true"
        data-testid="dnd-live-region"
        style={visuallyHidden}
      >
        {announcement}
      </div>
    </DragStateContext.Provider>
  );
}
