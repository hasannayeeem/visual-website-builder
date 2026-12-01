import { deepEqual } from '../model/equality';

/**
 * Pure snapshot-based undo/redo (SPEC §6.1, ADR-002). Generic over the snapshot type;
 * the store uses it with PageDocument. Every function returns the same reference
 * when nothing changes.
 */

export const HISTORY_LIMIT = 100;
export const COALESCE_WINDOW_MS = 500;

export type CoalesceState = { readonly key: string; readonly at: number } | null;

export type History<T> = {
  readonly past: readonly T[];
  readonly present: T;
  readonly future: readonly T[];
  readonly coalesce: CoalesceState;
};

export type RecordOptions = { readonly coalesceKey?: string; readonly now: number };

export const createHistory = <T>(present: T): History<T> => ({
  past: [],
  present,
  future: [],
  coalesce: null,
});

export const canUndo = <T>(h: History<T>): boolean => h.past.length > 0;
export const canRedo = <T>(h: History<T>): boolean => h.future.length > 0;

const canMerge = <T>(h: History<T>, { coalesceKey, now }: RecordOptions): boolean =>
  coalesceKey !== undefined &&
  h.coalesce !== null &&
  h.coalesce.key === coalesceKey &&
  now - h.coalesce.at <= COALESCE_WINDOW_MS;

/** Records a new present (SPEC §6.1/§6.2). */
export function record<T>(h: History<T>, next: T, options: RecordOptions): History<T> {
  if (next === h.present) return h;

  if (canMerge(h, options)) {
    const previous = h.past[h.past.length - 1];
    // Self-cancelling burst (P3-D3): drop only the burst's own entry and keep the
    // original snapshot reference as present.
    if (h.past.length > 0 && deepEqual(next, previous)) {
      return { past: h.past.slice(0, -1), present: previous as T, future: [], coalesce: null };
    }
    return {
      past: h.past,
      present: next,
      future: [],
      coalesce: { key: options.coalesceKey as string, at: options.now },
    };
  }

  return {
    past: [...h.past, h.present].slice(-HISTORY_LIMIT),
    present: next,
    future: [],
    coalesce:
      options.coalesceKey === undefined ? null : { key: options.coalesceKey, at: options.now },
  };
}

export function undo<T>(h: History<T>): History<T> {
  if (!canUndo(h)) return h;
  return {
    past: h.past.slice(0, -1),
    present: h.past[h.past.length - 1] as T,
    future: [h.present, ...h.future],
    coalesce: null,
  };
}

export function redo<T>(h: History<T>): History<T> {
  if (!canRedo(h)) return h;
  return {
    past: [...h.past, h.present],
    present: h.future[0] as T,
    future: h.future.slice(1),
    coalesce: null,
  };
}

export function breakCoalescing<T>(h: History<T>): History<T> {
  return h.coalesce === null ? h : { ...h, coalesce: null };
}
