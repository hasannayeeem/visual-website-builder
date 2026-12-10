import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  breakCoalescing,
  createHistory,
  record,
  redo,
  undo,
  type History,
} from '@/core/history/history';
import type { Clock, IdGenerator } from '@/core/ids';
import type { Issue } from '@/core/inspector/types';
import { createEmptyDocument } from '@/core/model/factory';
import { checkInvariants } from '@/core/model/invariants';
import type { Created, OperationResult } from '@/core/model/operations';
import { getNode } from '@/core/model/queries';
import type { NodeId, PageDocument } from '@/core/model/schema';
import { repairSelection } from '@/core/model/selection';
import type { PersistenceError } from '@/core/persistence/errors';
import type { PersistenceNotice, PersistenceStatus } from '@/core/persistence/startup';

/**
 * Editor store (SPEC §5). Slices: history, selection, ui (P3-D1), persistence (P4) and
 * inspector (P9).
 * All domain logic lives in pure core modules; the store only sequences them.
 */

/** Persistence slice (SPEC §5.1, P4-D3). Never part of undo/redo history. */
export type PersistenceState = {
  readonly status: PersistenceStatus;
  readonly error: PersistenceError | null;
  readonly externalChange: boolean;
  readonly notice: PersistenceNotice | null;
};

/**
 * Inspector slice (SPEC §5.1, P9-D4). Never part of undo/redo history (SPEC §6.2).
 * `forDocument` is the document the issues were computed for; `failed` marks that the latest run
 * failed, so its (kept) issues are never presented as current.
 */
export type InspectorState = {
  readonly issues: readonly Issue[];
  readonly running: boolean;
  readonly forDocument: PageDocument | null;
  readonly failed: boolean;
};

export type Breakpoint = 'desktop' | 'tablet' | 'mobile';
export type EditorMode = 'edit' | 'preview';

/** A document edit: a pure core operation applied to the current document. */
export type EditOperation<T extends PageDocument | Created> = (
  document: PageDocument,
  ids: IdGenerator,
) => OperationResult<T>;

export type EditOptions = { readonly coalesceKey?: string };

export type EditorState = {
  readonly history: History<PageDocument>;
  readonly selection: { readonly selectedId: NodeId | null };
  readonly ui: {
    readonly breakpoint: Breakpoint;
    readonly mode: EditorMode;
    readonly inspectorOpen: boolean;
  };
  readonly persistence: PersistenceState;
  readonly inspector: InspectorState;

  /** The single entry point for user-initiated document edits (SPEC §5.2). */
  applyEdit<T extends PageDocument | Created>(
    operation: EditOperation<T>,
    options?: EditOptions,
  ): OperationResult<T>;
  undo(): void;
  redo(): void;
  breakCoalescing(): void;
  select(id: NodeId | null): void;
  setBreakpoint(breakpoint: Breakpoint): void;
  setMode(mode: EditorMode): void;
  toggleInspector(): void;
  /** Replace actions: set the document and clear history and selection (SPEC §6.2). */
  loadDocument(document: PageDocument): void;
  importDocument(document: PageDocument): void;
  resetDocument(): void;
  /** Updates only the persistence slice; never touches history (SPEC §9.5). */
  setPersistence(patch: Partial<PersistenceState>): void;
  /** Inspector actions: they update only the inspector slice (SPEC §6.2). */
  setInspectorRunning(running: boolean): void;
  /** Applies results only if `forDocument` is the current document (stale guard, SPEC §12.2). */
  applyInspectorResult(issues: readonly Issue[], forDocument: PageDocument): void;
  /** The latest run failed: ends it and keeps the previous issues, marked as not current. */
  inspectionFailed(): void;
};

/** Injected dependencies (P3-D4); production implementations are provided in P5. */
export type EditorStoreOptions = {
  readonly ids: IdGenerator;
  readonly clock: Clock;
  /** Dev-only structural check after every document change (SPEC §3.3). */
  readonly assertInvariants: boolean;
  readonly initialDocument: PageDocument;
};

export type EditorStore = StoreApi<EditorState>;

const isCreated = (value: PageDocument | Created): value is Created =>
  Object.hasOwn(value, 'document') && Object.hasOwn(value, 'nodeId');

export function createEditorStore(options: EditorStoreOptions): EditorStore {
  const { ids, clock } = options;

  /** Throws before any state change when the dev-only assertion is enabled. */
  const assertValid = (document: PageDocument): void => {
    if (!options.assertInvariants) return;
    const violations = checkInvariants(document);
    if (violations.length > 0) {
      const detail = violations.map((v) => `${v.code}: ${v.message}`).join('; ');
      throw new Error(`Document invariant violation: ${detail}`);
    }
  };

  assertValid(options.initialDocument);

  return createStore<EditorState>()((set, get) => {
    /** Applies a new history and repairs (or sets) the selection in one update. */
    const commit = (history: History<PageDocument>, selectedId?: NodeId | null): void => {
      const state = get();
      const nextSelectedId =
        selectedId === undefined
          ? repairSelection(state.history.present, history.present, state.selection.selectedId)
          : selectedId;
      set({
        history,
        selection:
          nextSelectedId === state.selection.selectedId
            ? state.selection
            : { selectedId: nextSelectedId },
      });
    };

    const replace = (document: PageDocument): void => {
      assertValid(document);
      set({ history: createHistory(document), selection: { selectedId: null } });
    };

    const updateUi = (patch: Partial<EditorState['ui']>): void => {
      const { ui } = get();
      const changed = (Object.keys(patch) as (keyof EditorState['ui'])[]).some(
        (key) => patch[key] !== ui[key],
      );
      if (changed) set({ ui: { ...ui, ...patch } });
    };

    return {
      history: createHistory(options.initialDocument),
      selection: { selectedId: null },
      ui: { breakpoint: 'desktop', mode: 'edit', inspectorOpen: false },
      persistence: { status: 'idle', error: null, externalChange: false, notice: null },
      inspector: { issues: [], running: false, forDocument: null, failed: false },

      applyEdit(operation, editOptions) {
        const state = get();
        // A throw here (broken IdGenerator contract) propagates before any state change (P3-D2).
        const result = operation(state.history.present, ids);
        if (!result.ok) return result;

        const created = isCreated(result.value);
        const document = created
          ? (result.value as Created).document
          : (result.value as PageDocument);
        if (document === state.history.present) return result; // no-op: no history, no update

        assertValid(document);
        const history = record(state.history, document, {
          coalesceKey: editOptions?.coalesceKey,
          now: clock.now(),
        });
        commit(history, created ? (result.value as Created).nodeId : undefined);
        return result;
      },

      undo() {
        const { history } = get();
        const next = undo(history);
        if (next !== history) commit(next);
      },

      redo() {
        const { history } = get();
        const next = redo(history);
        if (next !== history) commit(next);
      },

      breakCoalescing() {
        const { history } = get();
        const next = breakCoalescing(history);
        if (next !== history) set({ history: next });
      },

      select(id) {
        const { history, selection } = get();
        if (id === selection.selectedId) return;
        if (id !== null && !getNode(history.present, id)) return;
        // A selection change breaks coalescing (SPEC §6.2).
        set({ selection: { selectedId: id }, history: breakCoalescing(history) });
      },

      setBreakpoint: (breakpoint) => updateUi({ breakpoint }),
      setMode: (mode) => updateUi({ mode }),
      toggleInspector: () => updateUi({ inspectorOpen: !get().ui.inspectorOpen }),

      loadDocument: replace,
      importDocument: replace,
      resetDocument: () => replace(createEmptyDocument(ids)),

      setPersistence(patch) {
        const { persistence } = get();
        const changed = (Object.keys(patch) as (keyof PersistenceState)[]).some(
          (key) => patch[key] !== persistence[key],
        );
        if (changed) set({ persistence: { ...persistence, ...patch } });
      },

      setInspectorRunning(running) {
        const { inspector } = get();
        if (inspector.running !== running) set({ inspector: { ...inspector, running } });
      },

      applyInspectorResult(issues, forDocument) {
        if (forDocument !== get().history.present) return;
        set({ inspector: { issues, running: false, forDocument, failed: false } });
      },

      inspectionFailed() {
        const { inspector } = get();
        set({ inspector: { ...inspector, running: false, failed: true } });
      },
    };
  });
}
