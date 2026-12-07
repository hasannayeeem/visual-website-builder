'use client';

import type { ReactNode } from 'react';
import { getNode } from '@/core/model/queries';
import type { Node, NodeId, PageDocument } from '@/core/model/schema';
import { useEditor } from '../EditorProvider';
import { renderers } from '../renderers';

function PreviewNode({ doc, id }: { doc: PageDocument; id: NodeId }) {
  const node = getNode(doc, id);
  if (!node) return null;
  if (node.type === 'section') {
    const Section = renderers.section;
    return (
      <Section node={node}>
        {node.children.map((childId) => (
          <PreviewNode key={childId} doc={doc} id={childId} />
        ))}
      </Section>
    );
  }
  const Renderer = renderers[node.type] as (props: { node: Node }) => ReactNode;
  return <Renderer node={node} />;
}

/** Preview mode (FR-14, SPEC §10.5): the renderers alone, without NodeFrame or drop zones. */
export function PreviewContent() {
  const doc = useEditor((s) => s.history.present);
  return doc.rootIds.map((id) => <PreviewNode key={id} doc={doc} id={id} />);
}
