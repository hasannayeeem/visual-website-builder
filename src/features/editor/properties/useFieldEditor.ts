'use client';

import { useState } from 'react';
import type { OperationError } from '@/core/model/errors';
import { updateNodeProps, updatePageSettings } from '@/core/model/operations';
import { patchAtPath, valueAtPath } from '@/core/model/paths';
import { getNode } from '@/core/model/queries';
import type { NodeId, PageDocument } from '@/core/model/schema';
import { useEditor, useEditorStore } from '../EditorProvider';
import { useEditAction } from '../useEditAction';

export type FieldTarget = { kind: 'node'; nodeId: NodeId } | { kind: 'page' };

type Draft = { value: unknown; message: string; base: PageDocument };

function issueMessage(error: OperationError, key: string): string {
  if ('issues' in error) {
    const issue =
      error.issues.find((i) => i.path === key || i.path.startsWith(`${key}.`)) ?? error.issues[0];
    if (issue) return issue.message;
  }
  return error.message;
}

/**
 * One property field bound to the store (SPEC §4.2, §6.3; R3).
 * - The canonical value always comes from `history.present`.
 * - An invalid input becomes a local draft tied to the document it was typed against; any
 *   document change (edit, undo/redo, import, reset, load) makes that draft inactive, so a
 *   stale draft can never be shown over, or written onto, newer state.
 * - Drafts are never dispatched: only input events call `commit`, with the event's value.
 */
export function useFieldEditor(target: FieldTarget, key: string) {
  const store = useEditorStore();
  const run = useEditAction();
  const present = useEditor((s) => s.history.present);
  const [draft, setDraft] = useState<Draft | null>(null);

  // Discard (not just hide) a draft once the document differs: history reuses snapshots by
  // reference, so undo → redo can make the draft's base `present` again (R3). Adjusting
  // state during render is React's documented pattern for resetting on a changed input.
  if (draft !== null && draft.base !== present) setDraft(null);
  const active = draft !== null && draft.base === present ? draft : null;
  const source = target.kind === 'page' ? present.page : getNode(present, target.nodeId)?.props;

  const commit = (value: unknown) => {
    const patch = patchAtPath(key, value);
    const coalesceKey = target.kind === 'page' ? `page:${key}` : `${target.nodeId}:${key}`;
    const result = run(() =>
      store
        .getState()
        .applyEdit(
          (d) =>
            target.kind === 'page'
              ? updatePageSettings(d, patch)
              : updateNodeProps(d, target.nodeId, patch),
          { coalesceKey },
        ),
    );
    if (result === undefined) return; // unexpected error: handled by the error boundary
    if (result.ok) {
      setDraft(null);
    } else {
      // The store is unchanged (P3-D2); keep what the user typed and explain why.
      setDraft({
        value,
        message: issueMessage(result.error, key),
        base: store.getState().history.present,
      });
    }
  };

  return {
    value: active ? active.value : valueAtPath(source, key),
    error: active?.message,
    commit,
    /** Field blur / picker close ends the coalescing burst; it never writes (SPEC §6.2). */
    endBurst: () => store.getState().breakCoalescing(),
  };
}
