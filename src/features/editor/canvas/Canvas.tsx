'use client';

import { useLayoutEffect, useRef, type MouseEvent } from 'react';
import { useEditor, useEditorStore, useFocusRequest } from '../EditorProvider';
import { NodeFrame } from './NodeFrame';

/** The page being edited (SPEC §10.3): a labelled region rendering root sections. */
export function Canvas() {
  const rootIds = useEditor((s) => s.history.present.rootIds);
  const present = useEditor((s) => s.history.present);
  const selectedId = useEditor((s) => s.selection.selectedId);
  const store = useEditorStore();
  const focus = useFocusRequest();
  const region = useRef<HTMLDivElement>(null);

  // After a structural action, move focus to the selected node, or to the canvas when
  // nothing is selected (R2). Click selection and property edits never request focus.
  useLayoutEffect(() => {
    if (!focus.consume()) return;
    const target = selectedId
      ? region.current?.querySelector<HTMLElement>(
          `[data-node-id="${selectedId}"] [data-select-target]`,
        )
      : null;
    (target ?? region.current)?.focus();
  }, [present, selectedId, focus]);

  // Only a click on the canvas background (outside every node) deselects.
  const onBackgroundClick = (event: MouseEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest('[data-node-id]') === null) {
      store.getState().select(null);
    }
  };

  return (
    <div
      ref={region}
      role="region"
      aria-label="Canvas"
      tabIndex={-1}
      data-testid="canvas"
      className="aiwb-canvas"
      onClick={onBackgroundClick}
      style={{ background: '#fff', minHeight: '100%', padding: 24, outline: 'none' }}
    >
      {rootIds.length === 0 ? (
        <p style={{ color: '#595959' }}>This page is empty. Add a section from the library.</p>
      ) : (
        rootIds.map((id, index) => <NodeFrame key={id} id={id} sectionIndex={index} />)
      )}
    </div>
  );
}
