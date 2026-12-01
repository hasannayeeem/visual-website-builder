import type { LeafType } from '../../components/types';
import type { IdGenerator } from '../../ids';
import { createDefaultPageSettings, createNode, createSectionNode } from '../factory';
import type { Node, PageDocument } from '../schema';

/** Deterministic IDs: `${prefix}-1`, `${prefix}-2`, … */
export function sequentialIds(prefix = 'id'): IdGenerator {
  let counter = 0;
  return { next: () => `${prefix}-${++counter}` };
}

export type SectionSpec = { id: string; children?: ReadonlyArray<{ id: string; type: LeafType }> };

/** Builds a valid document from a compact outline. */
export function buildDoc(sections: readonly SectionSpec[]): PageDocument {
  const nodes: Record<string, Node> = {};
  for (const section of sections) {
    const children = section.children ?? [];
    nodes[section.id] = createSectionNode(
      section.id,
      children.map((child) => child.id),
    );
    for (const child of children) nodes[child.id] = createNode(child.type, child.id);
  }
  return { page: createDefaultPageSettings(), rootIds: sections.map((s) => s.id), nodes };
}

/** Recursively freezes a value so any mutation throws in strict-mode tests. */
export function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key]);
  }
  return value;
}
