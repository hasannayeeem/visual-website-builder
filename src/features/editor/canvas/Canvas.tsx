'use client';

import { Fragment, useLayoutEffect, useRef, type MouseEvent } from 'react';
import { RootGap } from '../../dnd/RootGap';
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
    const requested = focus.consume();
    if (!requested) return;
    const selector =
      requested === 'handle'
        ? `[data-drag-handle="${selectedId}"]`
        : `[data-node-id="${selectedId}"] [data-select-target]`;
    const target = selectedId ? region.current?.querySelector<HTMLElement>(selector) : null;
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
        // On an empty page the whole area is root slot 0 (P6-D2, D4).
        <RootGap index={0}>
          <p style={{ color: '#595959', margin: '24px 0', width: '100%' }}>
            This page is empty. Add a section from the library.
          </p>
        </RootGap>
      ) : (
        <>
          {rootIds.map((id, index) => (
            <Fragment key={id}>
              <RootGap index={index} />
              <NodeFrame id={id} sectionIndex={index} />
            </Fragment>
          ))}
          <RootGap index={rootIds.length} />
        </>
      )}
    </div>
  );
}
