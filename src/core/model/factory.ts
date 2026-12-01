import type { ComponentType } from '../components/types';
import type { IdGenerator } from '../ids';
import { registry } from '../registry';
import type { Node, NodeId, PageDocument, PageSettings, SectionNode } from './schema';

export const createDefaultPageSettings = (): PageSettings => ({
  title: 'Untitled page',
  description: '',
  lang: 'en',
});

export function createSectionNode(id: NodeId, children: readonly NodeId[] = []): SectionNode {
  return {
    id,
    type: 'section',
    props: registry.section.createDefaultProps(),
    children: [...children],
  };
}

/** Creates a node with its definition's default props (SPEC §3.4). */
export function createNode(type: ComponentType, id: NodeId): Node {
  switch (type) {
    case 'heading':
      return { id, type, props: registry.heading.createDefaultProps() };
    case 'text':
      return { id, type, props: registry.text.createDefaultProps() };
    case 'image':
      return { id, type, props: registry.image.createDefaultProps() };
    case 'button':
      return { id, type, props: registry.button.createDefaultProps() };
    case 'section':
      return createSectionNode(id);
  }
}

/** Blank document: default page settings and one empty Section (SPEC §9.4). */
export function createEmptyDocument(ids: IdGenerator): PageDocument {
  const section = createSectionNode(ids.next());
  return {
    page: createDefaultPageSettings(),
    rootIds: [section.id],
    nodes: { [section.id]: section },
  };
}
