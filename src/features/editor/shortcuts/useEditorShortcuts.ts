'use client';

import { useEffect, useRef } from 'react';
import { useIsDragging } from '../../dnd/DragStateContext';
import { useDialogs, useEditorStore } from '../EditorProvider';
import { useNodeActions } from '../useNodeActions';
import { isEditableTarget, isInsidePopup, isPopupOpen } from './isEditableTarget';

/**
 * Editor keyboard shortcuts (SPEC §7) on a single window listener.
 * - Ignored during IME composition, inside AntD popups and while any modal is open (R4).
 * - Esc deselects even from inputs, unless a modal or popup is open (P5-D5).
 * - Editing shortcuts are ignored in editable elements, so native editing wins.
 * - preventDefault only when a shortcut actually acts.
 * - In preview mode only Esc acts: it exits preview (P7-D5).
 * - Ignored during a drag and for keys another handler already consumed, e.g. the drag
 *   sensor's Esc/Space/Enter (SPEC §7, P6-D4).
 */
export function useEditorShortcuts(): void {
  const store = useEditorStore();
  const dialogs = useDialogs();
  const actions = useNodeActions();
  const dragging = useIsDragging();
  const draggingRef = useRef(dragging);
  useEffect(() => {
    draggingRef.current = dragging;
  }, [dragging]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || draggingRef.current) return;
      if (event.isComposing || event.keyCode === 229) return;
      if (dialogs.isDialogOpen() || isInsidePopup(event.target)) return;

      // Preview is read-only (P7-D5): Esc exits (keeping the selection), nothing else acts.
      if (store.getState().ui.mode === 'preview') {
        if (event.key === 'Escape' && !isPopupOpen()) {
          store.getState().setMode('edit');
          event.preventDefault();
        }
        return;
      }

      if (event.key === 'Escape') {
        if (isPopupOpen()) return;
        store.getState().select(null);
        document.querySelector<HTMLElement>('[data-testid="canvas"]')?.focus();
        return;
      }
      if (isEditableTarget(event.target)) return;

      const mod = event.metaKey || event.ctrlKey;
      const key = event.key.toLowerCase();
      const selectedId = store.getState().selection.selectedId;
      let acted = false;

      if (mod && key === 'z' && !event.shiftKey) {
        actions.undo();
        acted = true;
      } else if ((mod && key === 'z' && event.shiftKey) || (event.ctrlKey && key === 'y')) {
        actions.redo();
        acted = true;
      } else if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId) {
        actions.remove(selectedId);
        acted = true;
      } else if (mod && key === 'd' && selectedId) {
        actions.duplicate(selectedId);
        acted = true;
      }
      if (acted) event.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [store, dialogs, actions]);
}
