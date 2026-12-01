import { describe, expect, it } from 'vitest';
import {
  COALESCE_WINDOW_MS,
  HISTORY_LIMIT,
  breakCoalescing,
  canRedo,
  canUndo,
  createHistory,
  record,
  redo,
  undo,
  type History,
} from './history';

type Doc = { readonly text: string };
const doc = (text: string): Doc => ({ text });

const A = doc('a');
const B = doc('b');
const C = doc('c');

describe('createHistory', () => {
  it('starts with empty stacks and no coalescing', () => {
    const h = createHistory(A);
    expect(h).toEqual({ past: [], present: A, future: [], coalesce: null });
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(false);
  });
});

describe('record', () => {
  it('returns the same history for a no-op (same reference)', () => {
    const h = createHistory(A);
    expect(record(h, A, { now: 0 })).toBe(h);
    expect(record(h, A, { now: 0, coalesceKey: 'k' })).toBe(h);
  });

  it('pushes the previous present and clears redo', () => {
    const h = undo(record(record(createHistory(A), B, { now: 0 }), C, { now: 1000 }));
    expect(canRedo(h)).toBe(true);
    const next = record(h, C, { now: 2000 });
    expect(next.past).toEqual([A, B]);
    expect(next.present).toBe(C);
    expect(next.future).toEqual([]);
  });

  it('an edit without a coalesce key clears coalescing state', () => {
    const keyed = record(createHistory(A), B, { now: 0, coalesceKey: 'k' });
    expect(keyed.coalesce).toEqual({ key: 'k', at: 0 });
    expect(record(keyed, C, { now: 1 }).coalesce).toBeNull();
  });

  describe('coalescing', () => {
    const started = record(createHistory(A), B, { now: 1000, coalesceKey: 'n1:text' });

    it('merges an edit with the same key inside the window', () => {
      const merged = record(started, C, { now: 1200, coalesceKey: 'n1:text' });
      expect(merged.past).toEqual([A]);
      expect(merged.present).toBe(C);
      expect(merged.coalesce).toEqual({ key: 'n1:text', at: 1200 });
    });

    it(`merges at exactly ${COALESCE_WINDOW_MS} ms and not at ${COALESCE_WINDOW_MS + 1} ms`, () => {
      const atBoundary = record(started, C, {
        now: 1000 + COALESCE_WINDOW_MS,
        coalesceKey: 'n1:text',
      });
      expect(atBoundary.past).toEqual([A]);
      const past = record(started, C, { now: 1001 + COALESCE_WINDOW_MS, coalesceKey: 'n1:text' });
      expect(past.past).toEqual([A, B]);
    });

    it('uses a sliding window measured from the last merged edit', () => {
      let h = started;
      for (const [i, now] of [1400, 1800, 2200, 2600].entries()) {
        h = record(h, doc(`t${i}`), { now, coalesceKey: 'n1:text' });
      }
      expect(h.past).toEqual([A]);
      expect(h.present).toEqual(doc('t3'));
    });

    it('does not merge a different key (e.g. another field, SPEC E17)', () => {
      const other = record(started, C, { now: 1100, coalesceKey: 'n1:level' });
      expect(other.past).toEqual([A, B]);
      expect(other.coalesce).toEqual({ key: 'n1:level', at: 1100 });
    });

    it('does not merge a keyed edit after an unkeyed edit', () => {
      const structural = record(started, C, { now: 1100 });
      const keyed = record(structural, doc('d'), { now: 1200, coalesceKey: 'n1:text' });
      expect(keyed.past).toEqual([A, B, C]);
    });
  });

  describe('self-cancelling coalesced burst (P3-D3)', () => {
    it("removes only the burst's own entry, restores the original reference and resets coalescing", () => {
      const base = record(createHistory(A), B, { now: 0 }); // unrelated earlier entry: past [A]
      const burst = record(base, C, { now: 1000, coalesceKey: 'k' }); // past [A, B]
      const cancelled = record(burst, doc('b'), { now: 1100, coalesceKey: 'k' }); // deep-equals B
      expect(cancelled.past).toEqual([A]);
      expect(cancelled.past[0]).toBe(A);
      expect(cancelled.present).toBe(B);
      expect(cancelled.future).toEqual([]);
      expect(cancelled.coalesce).toBeNull();
    });

    it('does not apply to ordinary (non-merged) edits that restore an earlier state', () => {
      const h = record(record(createHistory(A), B, { now: 0 }), doc('a'), { now: 1 });
      expect(h.past).toEqual([A, B]);
    });

    it('does not apply when the burst ends in a different state', () => {
      const burst = record(createHistory(A), B, { now: 0, coalesceKey: 'k' });
      const merged = record(burst, C, { now: 100, coalesceKey: 'k' });
      expect(merged.past).toEqual([A]);
      expect(merged.coalesce).not.toBeNull();
    });
  });

  describe(`history limit (${HISTORY_LIMIT})`, () => {
    it('keeps the most recent 100 entries; the 101st edit drops the oldest (SPEC E18)', () => {
      const docs = Array.from({ length: HISTORY_LIMIT + 2 }, (_, i) => doc(`d${i}`));
      let h: History<Doc> = createHistory(docs[0]!);
      for (let i = 1; i <= HISTORY_LIMIT; i++) h = record(h, docs[i]!, { now: i * 1000 });
      expect(h.past).toHaveLength(HISTORY_LIMIT);
      expect(h.past[0]).toBe(docs[0]);

      h = record(h, docs[HISTORY_LIMIT + 1]!, { now: 999_999 });
      expect(h.past).toHaveLength(HISTORY_LIMIT);
      expect(h.past[0]).toBe(docs[1]);
      expect(h.present).toBe(docs[HISTORY_LIMIT + 1]);
    });
  });
});

describe('undo / redo', () => {
  const h = record(record(createHistory(A), B, { now: 0 }), C, { now: 1000, coalesceKey: 'k' });

  it('undo moves present to future and resets coalescing', () => {
    const u = undo(h);
    expect(u).toEqual({ past: [A], present: B, future: [C], coalesce: null });
    expect(u.present).toBe(B);
  });

  it('redo restores the exact snapshot reference', () => {
    const r = redo(undo(h));
    expect(r.present).toBe(C);
    expect(r.past).toEqual([A, B]);
    expect(r.future).toEqual([]);
    expect(r.coalesce).toBeNull();
  });

  it('multiple undo then redo walk the stacks in order', () => {
    const bottom = undo(undo(h));
    expect(bottom.present).toBe(A);
    expect(bottom.future).toEqual([B, C]);
    expect(redo(bottom).present).toBe(B);
  });

  it('undo/redo at the edge of the stack return the same history', () => {
    const start = createHistory(A);
    expect(undo(start)).toBe(start);
    expect(redo(start)).toBe(start);
  });
});

describe('breakCoalescing', () => {
  it('clears coalescing state', () => {
    const keyed = record(createHistory(A), B, { now: 0, coalesceKey: 'k' });
    const broken = breakCoalescing(keyed);
    expect(broken.coalesce).toBeNull();
    expect(record(broken, C, { now: 100, coalesceKey: 'k' }).past).toEqual([A, B]);
  });

  it('returns the same history when there is nothing to break', () => {
    const h = createHistory(A);
    expect(breakCoalescing(h)).toBe(h);
  });
});
