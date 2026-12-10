import type { InspectorProvider, Issue } from '@/core/inspector/types';
import type { PageDocument } from '@/core/model/schema';
import type { EditorStore } from './editorStore';

/** Re-run delay after the last document change (SPEC §12.2). */
export const INSPECTOR_DEBOUNCE_MS = 300;

export type InspectorControllerOptions = {
  readonly store: EditorStore;
  readonly provider: InspectorProvider;
  readonly debounceMs?: number;
};

export type InspectorController = ReturnType<typeof createInspectorController>;

/**
 * Framework-free inspector orchestration (SPEC §12.2, P9-D3). It only writes the inspector slice,
 * so it never creates undo/redo history.
 *
 * Race rules (P9-D3′):
 * - every run gets its own AbortController; starting a run (or disposing) aborts the last one;
 * - only the run whose controller is still `current` may apply results, end the running state or
 *   report failure, so an older run can neither overwrite a newer result nor clear a newer run's
 *   `running`. Identity, not the document, decides: two runs of the same document reference
 *   are still told apart;
 * - the store additionally drops results whose document is no longer current (stale guard);
 * - every provider promise is handled, so no rejection goes unhandled.
 *
 * Triggers (P9-D3″): automatic runs follow only a change of `history.present`. Updates to the
 * inspector slice or any other non-document state never schedule a run.
 */
export function createInspectorController(options: InspectorControllerOptions) {
  const { store, provider } = options;
  const debounceMs = options.debounceMs ?? INSPECTOR_DEBOUNCE_MS;

  let timer: ReturnType<typeof setTimeout> | undefined;
  /** The latest run's controller; undefined once it has settled or after dispose. */
  let current: AbortController | undefined;
  let disposed = false;
  let unsubscribe: (() => void) | undefined;

  const cancelPending = (): void => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };

  const analyze = (doc: PageDocument, signal: AbortSignal): Promise<Issue[]> => {
    try {
      return provider.analyze(doc, { signal });
    } catch (error) {
      // A provider that throws instead of rejecting is still just a failed run.
      return Promise.reject(error);
    }
  };

  const run = (): void => {
    if (disposed) return;
    cancelPending();
    current?.abort();
    const controller = new AbortController();
    current = controller;
    const doc = store.getState().history.present;
    store.getState().setInspectorRunning(true);

    const isLatest = () => current === controller;
    analyze(doc, controller.signal).then(
      (issues) => {
        if (!isLatest()) return;
        current = undefined;
        store.getState().applyInspectorResult(issues, doc);
      },
      () => {
        if (!isLatest()) return;
        current = undefined;
        store.getState().inspectionFailed();
      },
    );
  };

  /**
   * A pending run counts as running, so outdated results are never presented as current. It also
   * supersedes the in-flight run (review finding F3): that run is aborted and can no longer apply
   * results, end `running` or report a failure, even if the document returns to its reference
   * (edit, then undo) before the pending run starts.
   */
  const schedule = (): void => {
    if (disposed) return;
    cancelPending();
    current?.abort();
    current = undefined;
    store.getState().setInspectorRunning(true);
    timer = setTimeout(run, debounceMs);
  };

  return {
    /** Subscribes to document changes and runs once for the current document. */
    start(): void {
      if (disposed || unsubscribe) return;
      unsubscribe = store.subscribe((state, previous) => {
        if (state.history.present !== previous.history.present) schedule();
      });
      run();
    },

    /** The "Run" button: runs now, cancelling any pending debounce. */
    runNow: run,

    /** Stops for good: no pending or in-flight run will touch the store afterwards. */
    dispose(): void {
      if (disposed) return;
      disposed = true;
      unsubscribe?.();
      cancelPending();
      current?.abort();
      current = undefined;
      store.getState().setInspectorRunning(false);
    },
  };
}
