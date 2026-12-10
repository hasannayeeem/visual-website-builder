'use client';

import { useMemo, useState, useSyncExternalStore } from 'react';
import { deepEqual } from '@/core/model/equality';
import type { OperationError } from '@/core/model/errors';
import { updateNodeProps, updatePageSettings } from '@/core/model/operations';
import { patchAtPath, valueAtPath } from '@/core/model/paths';
import { getNode } from '@/core/model/queries';
import type { NodeId, PageDocument } from '@/core/model/schema';
import type { EditorStore } from '@/state/editorStore';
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
 * A snapshot function for the stored value at `key` of a node's props (or of the page settings
 * when `nodeId` is null), compared structurally. Validation rebuilds a node's props on every
 * edit, so an unchanged nested value (a Length, a spacing object) is a new object each time;
 * returning the previous snapshot when the value is deep-equal keeps fields whose value did not
 * change from re-rendering (P10, NFR-1). `useSyncExternalStore` requires exactly this: the same
 * snapshot for unchanged data. Each field owns one instance (and so one cache).
 */
function fieldValueSnapshot(store: EditorStore, nodeId: NodeId | null, key: string) {
  let cached: { value: unknown } | null = null;
  return (): unknown => {
    const present = store.getState().history.present;
    const source = nodeId === null ? present.page : getNode(present, nodeId)?.props;
    const next = valueAtPath(source, key);
    if (cached === null || !deepEqual(cached.value, next)) cached = { value: next };
    return cached.value;
  };
}

function useFieldValue(store: EditorStore, nodeId: NodeId | null, key: string): unknown {
  const getSnapshot = useMemo(() => fieldValueSnapshot(store, nodeId, key), [store, nodeId, key]);
  return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);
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
  const nodeId = target.kind === 'node' ? target.nodeId : null;
  const value = useFieldValue(store, nodeId, key);
  const [draft, setDraft] = useState<Draft | null>(null);
  // The whole document is subscribed to only while a draft exists (P10, NFR-1): without a draft
  // the field depends on its own value alone, so an edit re-renders only the fields it changed.
  const present = useEditor((s) => (draft !== null ? s.history.present : null));

  // Discard (not just hide) a draft once the document differs: history reuses snapshots by
  // reference, so undo → redo can make the draft's base `present` again (R3). Adjusting
  // state during render is React's documented pattern for resetting on a changed input.
  if (draft !== null && draft.base !== present) setDraft(null);
  const active = draft !== null && draft.base === present ? draft : null;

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
    value: active ? active.value : value,
    error: active?.message,
    commit,
    /** Field blur / picker close ends the coalescing burst; it never writes (SPEC §6.2). */
    endBurst: () => store.getState().breakCoalescing(),
  };
}
