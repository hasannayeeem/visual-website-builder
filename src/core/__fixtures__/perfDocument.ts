import type { ComponentType } from '../components/types';
import { createNode, createSectionNode } from '../model/factory';
import type { Node, PageDocument } from '../model/schema';

/**
 * The seeded performance fixture (PLAN P10-D2, NFR-1 – NFR-3): 20 Sections with 9 leaves each,
 * 200 nodes in all. Images have no `src`, so the fixture needs no network (P10-D5).
 * Shared by the fixture's unit test (it must pass the real load pipeline) and `perf.spec.ts`.
 */
export const PERF_SECTIONS = 20;
export const PERF_LEAVES_PER_SECTION = 9;

const LEAF_PATTERN: readonly Exclude<ComponentType, 'section'>[] = [
  'heading',
  'text',
  'button',
  'image',
  'text',
  'heading',
  'text',
  'button',
  'text',
];

export const perfSectionId = (section: number) => `s${section}`;
export const perfLeafId = (section: number, leaf: number) => `s${section}-n${leaf}`;

function leaf(type: Exclude<ComponentType, 'section'>, id: string, label: string): Node {
  const node = createNode(type, id);
  switch (node.type) {
    case 'heading':
      return { ...node, props: { ...node.props, text: `Heading ${label}` } };
    case 'text':
      return { ...node, props: { ...node.props, text: `Paragraph ${label} with some body text.` } };
    case 'button':
      return { ...node, props: { ...node.props, label: `Button ${label}` } };
    case 'image':
      return { ...node, props: { ...node.props, alt: `Image ${label}` } };
    default:
      return node;
  }
}

export function createPerfDocument(): PageDocument {
  const nodes: Record<string, Node> = {};
  const rootIds: string[] = [];
  for (let s = 1; s <= PERF_SECTIONS; s += 1) {
    const children: string[] = [];
    LEAF_PATTERN.forEach((type, index) => {
      const id = perfLeafId(s, index + 1);
      nodes[id] = leaf(type, id, `${s}.${index + 1}`);
      children.push(id);
    });
    const section = createSectionNode(perfSectionId(s), children);
    nodes[section.id] = section;
    rootIds.push(section.id);
  }
  return {
    page: { title: 'Performance fixture', description: 'Seeded 200-node document', lang: 'en' },
    rootIds,
    nodes,
  };
}

/** The stored envelope, as the app's autosave writes it. */
export const perfEnvelope = (): string =>
  JSON.stringify({
    schemaVersion: 1,
    savedAt: '2026-12-10T00:00:00.000Z',
    document: createPerfDocument(),
  });
