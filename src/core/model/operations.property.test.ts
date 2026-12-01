import { describe, expect, it } from 'vitest';
import { COMPONENT_TYPES } from '../components/types';
import { deepFreeze, sequentialIds } from './__fixtures__/builders';
import { createRandom, type Random } from './__fixtures__/prng';
import { createEmptyDocument } from './factory';
import { checkInvariants } from './invariants';
import {
  addNode,
  duplicateNode,
  moveNode,
  removeNode,
  updateNodeProps,
  updatePageSettings,
} from './operations';
import type { Placement } from './placement';
import { PageDocumentSchema, type PageDocument } from './schema';

/**
 * Seeded randomized sequences (deterministic, reproducible by seed):
 * after every operation the document satisfies the schema and invariants I1–I6,
 * failed operations leave the input untouched, and inputs are never mutated
 * (documents are deep-frozen and compared before/after).
 */
const SEEDS = 200;
const STEPS = 60;

const OPERATIONS = ['add', 'add', 'remove', 'duplicate', 'move', 'move', 'props', 'page'] as const;
type OperationName = (typeof OPERATIONS)[number];

const PROPS_PATCHES: ReadonlyArray<Record<string, unknown>> = [
  { text: 'Hello' },
  { level: 1 },
  { label: 'Go' },
  { direction: 'row' },
  { decorative: true },
  { style: { color: '#123456' } },
  { style: { color: undefined } },
  { style: { fontSize: { value: 2, unit: 'rem' } } },
  { style: { padding: { top: { value: 4, unit: 'px' } } } },
  { style: { color: 'red' } },
  { level: 9 },
  { unknown: true },
];

const PAGE_PATCHES: ReadonlyArray<Record<string, unknown>> = [
  { title: 'Home' },
  { description: 'About us' },
  { lang: 'de' },
  { lang: 'not a tag' },
];

function randomPlacement(rng: Random, doc: PageDocument): Placement {
  const parents = [null, ...Object.keys(doc.nodes), 'ghost'];
  const parentId = rng.pick(parents);
  const parent = parentId === null ? undefined : doc.nodes[parentId];
  const length =
    parentId === null
      ? doc.rootIds.length
      : parent?.type === 'section'
        ? parent.children.length
        : 0;
  return { parentId, index: rng.int(length + 2) };
}

const randomId = (rng: Random, doc: PageDocument): string =>
  rng.pick([...Object.keys(doc.nodes), 'ghost']);

describe('operations: seeded randomized sequences', () => {
  it(`keep schema and invariants valid across ${SEEDS} seeds × ${STEPS} steps`, () => {
    const outcomes: Record<OperationName, { ok: number; failed: number }> = {
      add: { ok: 0, failed: 0 },
      remove: { ok: 0, failed: 0 },
      duplicate: { ok: 0, failed: 0 },
      move: { ok: 0, failed: 0 },
      props: { ok: 0, failed: 0 },
      page: { ok: 0, failed: 0 },
    };
    let emptyDocumentLeafAdds = 0;

    for (let seed = 1; seed <= SEEDS; seed++) {
      const rng = createRandom(seed);
      const ids = sequentialIds(`r${seed}`);
      let doc = deepFreeze(createEmptyDocument(ids));

      for (let step = 0; step < STEPS; step++) {
        const context = `seed ${seed}, step ${step}`;
        const before = JSON.stringify(doc);
        const operation = rng.pick(OPERATIONS);
        const wasEmpty = doc.rootIds.length === 0;

        let next: PageDocument | undefined;
        switch (operation) {
          case 'add': {
            const type = rng.pick(COMPONENT_TYPES);
            const placement = randomPlacement(rng, doc);
            const result = addNode(doc, type, placement, ids);
            if (result.ok) {
              next = result.value.document;
              expect(next.nodes[result.value.nodeId]?.type, context).toBe(type);
              if (wasEmpty && type !== 'section') emptyDocumentLeafAdds++;
            }
            break;
          }
          case 'remove': {
            const result = removeNode(doc, randomId(rng, doc));
            if (result.ok) next = result.value;
            break;
          }
          case 'duplicate': {
            const id = randomId(rng, doc);
            const result = duplicateNode(doc, id, ids);
            if (result.ok) {
              next = result.value.document;
              expect(next.nodes[result.value.nodeId]?.type, context).toBe(doc.nodes[id]?.type);
            }
            break;
          }
          case 'move': {
            const result = moveNode(doc, randomId(rng, doc), randomPlacement(rng, doc));
            if (result.ok) next = result.value;
            break;
          }
          case 'props': {
            const result = updateNodeProps(doc, randomId(rng, doc), rng.pick(PROPS_PATCHES));
            if (result.ok) next = result.value;
            break;
          }
          case 'page': {
            const result = updatePageSettings(doc, rng.pick(PAGE_PATCHES));
            if (result.ok) next = result.value;
            break;
          }
        }

        expect(JSON.stringify(doc), `${context}: input mutated`).toBe(before);
        if (next === undefined) {
          outcomes[operation].failed++;
          continue;
        }
        outcomes[operation].ok++;
        expect(checkInvariants(next), context).toEqual([]);
        expect(PageDocumentSchema.safeParse(next).success, context).toBe(true);
        doc = deepFreeze(next);
      }
    }

    // Guard against a vacuous test: every operation must both succeed and fail.
    for (const [name, counts] of Object.entries(outcomes)) {
      expect(counts.ok, `${name} never succeeded`).toBeGreaterThan(0);
      expect(counts.failed, `${name} never failed`).toBeGreaterThan(0);
    }
    expect(emptyDocumentLeafAdds, 'D4 auto-section path never exercised').toBeGreaterThan(0);
  });

  it('is deterministic for a given seed', () => {
    const run = (seed: number) => {
      const rng = createRandom(seed);
      return Array.from({ length: 5 }, () => rng.next());
    };
    expect(run(42)).toEqual(run(42));
    expect(run(42)).not.toEqual(run(43));
  });
});
