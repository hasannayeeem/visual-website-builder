'use client';

import { useMemo } from 'react';
import type { ComponentType } from '@/core/components/types';
import { canRedo, canUndo } from '@/core/history/history';
import { addNode, duplicateNode, moveNode, removeNode } from '@/core/model/operations';
import { adjacentPlacement, clickAddPlacement } from '@/core/model/placement';
import type { NodeId } from '@/core/model/schema';
import type { EditOperation } from '@/state/editorStore';
import type { PageDocument } from '@/core/model/schema';
import type { Created } from '@/core/model/operations';
import { useEditorStore, useFocusRequest } from './EditorProvider';
import { useEditAction } from './useEditAction';

/**
 * Structural editor actions shared by the node toolbar, the main toolbar, the library and
 * keyboard shortcuts. Each runs a core operation through `applyEdit` (no logic here) and
 * requests focus on the resulting selection only when the document actually changed (R2).
 */
export function useNodeActions() {
  const store = useEditorStore();
  const focus = useFocusRequest();
  const run = useEditAction();

  return useMemo(() => {
    const structural = <T extends PageDocument | Created>(operation: EditOperation<T>) =>
      run(() => {
        const before = store.getState().history.present;
        const result = store.getState().applyEdit(operation);
        if (store.getState().history.present !== before) focus.request();
        return result;
      });

    const present = () => store.getState().history.present;

    return {
      add: (type: ComponentType) => {
        const placement = clickAddPlacement(present(), type, store.getState().selection.selectedId);
        return structural((d, ids) => addNode(d, type, placement, ids));
      },
      remove: (id: NodeId) => structural((d) => removeNode(d, id)),
      duplicate: (id: NodeId) => structural((d, ids) => duplicateNode(d, id, ids)),
      canMove: (id: NodeId, direction: 'up' | 'down') =>
        adjacentPlacement(present(), id, direction) !== null,
      move: (id: NodeId, direction: 'up' | 'down') => {
        const placement = adjacentPlacement(present(), id, direction);
        if (placement) structural((d) => moveNode(d, id, placement));
      },
      undo: () =>
        run(() => {
          if (!canUndo(store.getState().history)) return;
          store.getState().undo();
          focus.request();
        }),
      redo: () =>
        run(() => {
          if (!canRedo(store.getState().history)) return;
          store.getState().redo();
          focus.request();
        }),
    };
  }, [store, focus, run]);
}
