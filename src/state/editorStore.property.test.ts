import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMPONENT_TYPES, type ComponentType } from '@/core/components/types';
import { COALESCE_WINDOW_MS, HISTORY_LIMIT } from '@/core/history/history';
import { buildDoc, deepFreeze, sequentialIds } from '@/core/model/__fixtures__/builders';
import { createRandom, type Random } from '@/core/model/__fixtures__/prng';
import { deepEqual } from '@/core/model/equality';
import { createEmptyDocument } from '@/core/model/factory';
import { checkInvariants } from '@/core/model/invariants';
import {
  addNode,
  duplicateNode,
  moveNode,
  removeNode,
  updateNodeProps,
  updatePageSettings,
  type Created,
} from '@/core/model/operations';
import type { Placement } from '@/core/model/placement';
import type { PageDocument } from '@/core/model/schema';
import { createEditorStore, type EditOperation } from './editorStore';

/**
 * Model-based randomized test. The oracle models history as a timeline + cursor
 * (a different formulation from the store's past/present/future stacks) and applies
 * the SPEC §6.1/§6.2 rules, including coalescing, self-cancelling bursts (P3-D3),
 * the 100-entry limit and replace actions. After every step the store must match the
 * oracle snapshot-for-snapshot (by reference), keep invariants, and hold a valid selection.
 */

const SEEDS = 40;
const STEPS = 400;

type Oracle = {
  timeline: PageDocument[];
  cursor: number;
  coalesce: { key: string; at: number } | null;
};

const oracleRecord = (o: Oracle, next: PageDocument, key: string | undefined, now: number) => {
  const present = o.timeline[o.cursor];
  if (next === present) return 'noop' as const;
  if (key !== undefined && o.coalesce?.key === key && now - o.coalesce.at <= COALESCE_WINDOW_MS) {
    if (o.cursor > 0 && deepEqual(next, o.timeline[o.cursor - 1])) {
      o.timeline = o.timeline.slice(0, o.cursor);
      o.cursor -= 1;
      o.coalesce = null;
      return 'cancelled' as const;
    }
    o.timeline = [...o.timeline.slice(0, o.cursor), next];
    o.coalesce = { key, at: now };
    return 'merged' as const;
  }
  o.timeline = [...o.timeline.slice(0, o.cursor + 1), next];
  if (o.timeline.length > HISTORY_LIMIT + 1) o.timeline = o.timeline.slice(-(HISTORY_LIMIT + 1));
  o.cursor = o.timeline.length - 1;
  o.coalesce = key === undefined ? null : { key, at: now };
  return 'pushed' as const;
};

const TIME_STEPS = [
  0,
  100,
  COALESCE_WINDOW_MS - 1,
  COALESCE_WINDOW_MS,
  COALESCE_WINDOW_MS + 1,
  2000,
];
const TEXT_VALUES = ['Heading', 'Text', 'x', 'xy'];

function randomPlacement(rng: Random, doc: PageDocument): Placement {
  const parentId = rng.pick([null, ...Object.keys(doc.nodes)]);
  const parent = parentId === null ? undefined : doc.nodes[parentId];
  const length =
    parentId === null
      ? doc.rootIds.length
      : parent?.type === 'section'
        ? parent.children.length
        : 0;
  return { parentId, index: rng.int(length + 2) };
}

type Edit = { op: EditOperation<PageDocument | Created>; key?: string };

function randomEdit(rng: Random, doc: PageDocument): Edit {
  const ids = Object.keys(doc.nodes);
  const textNodes = ids.filter((id) => ['heading', 'text'].includes(doc.nodes[id]?.type ?? ''));
  const roll = rng.next();
  if (roll < 0.45 && textNodes.length > 0) {
    const id = rng.pick(textNodes);
    const text = rng.pick(TEXT_VALUES);
    return { op: (d) => updateNodeProps(d, id, { text }), key: `${id}:text` };
  }
  if (roll < 0.5) {
    const title = rng.pick(['Untitled page', 'A']);
    return { op: (d) => updatePageSettings(d, { title }), key: 'page:title' };
  }
  const target = rng.pick([...ids, 'ghost']);
  switch (rng.int(4)) {
    case 0: {
      const type: ComponentType = rng.pick(COMPONENT_TYPES);
      const placement = randomPlacement(rng, doc);
      return { op: (d, g) => addNode(d, type, placement, g) };
    }
    case 1:
      return { op: (d) => removeNode(d, target) };
    case 2:
      return { op: (d, g) => duplicateNode(d, target, g) };
    default: {
      const placement = randomPlacement(rng, doc);
      return { op: (d) => moveNode(d, target, placement) };
    }
  }
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('editor store: seeded model-based sequences', () => {
  it(`matches the history oracle across ${SEEDS} seeds × ${STEPS} steps`, () => {
    const seen = {
      merged: 0,
      cancelled: 0,
      pushed: 0,
      capped: 0,
      undo: 0,
      redo: 0,
      replaced: 0,
      failed: 0,
    };

    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = createRandom(seed);
      const ids = sequentialIds(`s${seed}`);
      const initial = deepFreeze(createEmptyDocument(ids));
      const store = createEditorStore({
        ids,
        clock: { now: () => Date.now() },
        assertInvariants: true,
        initialDocument: initial,
      });
      const oracle: Oracle = { timeline: [initial], cursor: 0, coalesce: null };
      const replaceRate = seed % 2 === 0 ? 0.002 : 0.02;

      for (let step = 0; step < STEPS; step++) {
        const context = `seed ${seed}, step ${step}`;
        vi.advanceTimersByTime(rng.pick(TIME_STEPS));
        const state = store.getState();
        const roll = rng.next();

        if (roll < replaceRate) {
          const replacement = rng.chance(0.5)
            ? createEmptyDocument(ids)
            : deepFreeze(
                buildDoc([
                  {
                    id: `imp${seed}x${step}`,
                    children: [{ id: `impT${seed}x${step}`, type: 'text' }],
                  },
                ]),
              );
          if (rng.chance(0.5)) state.importDocument(replacement);
          else state.loadDocument(replacement);
          oracle.timeline = [replacement];
          oracle.cursor = 0;
          oracle.coalesce = null;
          seen.replaced++;
        } else if (roll < 0.12) {
          state.undo();
          if (oracle.cursor > 0) {
            oracle.cursor -= 1;
            oracle.coalesce = null;
            seen.undo++;
          }
        } else if (roll < 0.18) {
          state.redo();
          if (oracle.cursor < oracle.timeline.length - 1) {
            oracle.cursor += 1;
            oracle.coalesce = null;
            seen.redo++;
          }
        } else if (roll < 0.24) {
          const id = rng.pick([null, 'ghost', ...Object.keys(state.history.present.nodes)]);
          const changes =
            id !== state.selection.selectedId && (id === null || id in state.history.present.nodes);
          state.select(id);
          if (changes) oracle.coalesce = null;
        } else if (roll < 0.27) {
          state.breakCoalescing();
          oracle.coalesce = null;
        } else {
          const { op, key } = randomEdit(rng, state.history.present);
          let produced: PageDocument | Created | undefined;
          const result = state.applyEdit(
            (d, g) => {
              const r = op(d, g);
              if (r.ok) produced = r.value;
              return r;
            },
            key === undefined ? undefined : { coalesceKey: key },
          );
          if (!result.ok || produced === undefined) {
            seen.failed++;
          } else {
            const next = 'nodeId' in produced ? produced.document : produced;
            const outcome = oracleRecord(oracle, next, key, Date.now());
            if (outcome !== 'noop') seen[outcome]++;
            if ('nodeId' in produced) {
              expect(store.getState().selection.selectedId, context).toBe(produced.nodeId);
            }
          }
        }

        const { history, selection } = store.getState();
        // Snapshot-for-snapshot agreement with the oracle (by reference).
        expect(history.present, `${context}: present`).toBe(oracle.timeline[oracle.cursor]);
        expect(history.past.length, `${context}: past length`).toBe(oracle.cursor);
        expect(history.future.length, `${context}: future length`).toBe(
          oracle.timeline.length - 1 - oracle.cursor,
        );
        history.past.forEach((doc, i) =>
          expect(doc, `${context}: past[${i}]`).toBe(oracle.timeline[i]),
        );
        history.future.forEach((doc, i) =>
          expect(doc, `${context}: future[${i}]`).toBe(oracle.timeline[oracle.cursor + 1 + i]),
        );
        expect(history.coalesce, `${context}: coalesce`).toEqual(oracle.coalesce);
        // Structural and selection validity.
        expect(history.past.length).toBeLessThanOrEqual(HISTORY_LIMIT);
        if (history.past.length === HISTORY_LIMIT) seen.capped++;
        expect(checkInvariants(history.present), context).toEqual([]);
        if (selection.selectedId !== null) {
          expect(
            history.present.nodes[selection.selectedId],
            `${context}: selection`,
          ).toBeDefined();
        }
        // Snapshots must never be mutated later: freeze everything the store holds.
        deepFreeze(history.present);
      }
    }

    // Guard against a vacuous run: every behavior must have been exercised.
    for (const [name, count] of Object.entries(seen)) {
      expect(count, `${name} never exercised`).toBeGreaterThan(0);
    }
    // Explicit timeout: a deterministic 16,000-step run takes ~2.5 s alone, but can exceed
    // Vitest's 5 s default under coverage while other heavy suites run in parallel (P4).
  }, 30_000);
});
