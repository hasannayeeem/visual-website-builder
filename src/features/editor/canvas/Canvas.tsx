'use client';

import { Fragment, useLayoutEffect, useRef, type MouseEvent } from 'react';
import type { Breakpoint } from '@/state/editorStore';
import { baseStylesheet } from '@/core/export/baseStylesheet';
import { PAGE_DEFAULTS } from '@/core/export/pageDefaults';
import { RootGap } from '../../dnd/RootGap';
import { frameWidth } from '../preview/breakpoints';
import { useEditor, useEditorStore, useFocusRequest } from '../EditorProvider';
import { contentBox, fitScale } from './fit';
import { NodeFrame } from './NodeFrame';
import { PreviewContent } from './PreviewContent';
import { toReactStyle } from './styleAdapter';

/** Shared with the P8 export (SPEC §10.3, P7-D3); computed once. */
const BASE_CSS = baseStylesheet('.aiwb-canvas');
const PAGE_STYLE = toReactStyle(PAGE_DEFAULTS);

/**
 * Fits the frame to the work area (SPEC §10.2, P7-D9). The frame keeps its logical width and
 * is drawn at `scale` from its top-left corner; the sizer takes the scaled size, because a
 * transform doesn't change the layout box. Styles are written directly (not through React
 * state) so the new scale is in place before the layout's own layout effect restores the scroll
 * position. Returns the scale applied.
 */
function applyFit(frame: HTMLElement, sizer: HTMLElement, breakpoint: Breakpoint): number {
  const area = sizer.parentElement;
  const available = area ? contentBox(area) : { width: 0, height: 0 };
  const measured = available.width > 0;
  const logical = frameWidth(breakpoint);
  const scale = fitScale(available.width, logical);
  frame.style.transform = scale < 1 ? `scale(${scale})` : '';
  // Fill the visible height at any scale (rounded down, so an empty page never scrolls).
  frame.style.minHeight = measured ? `${Math.floor(available.height / scale)}px` : '';
  sizer.style.width = measured ? `${logical * scale}px` : '';
  sizer.style.height = measured ? `${frame.offsetHeight * scale}px` : '';
  frame.dataset.scale = String(scale);
  return scale;
}

/**
 * The page being edited (SPEC §10.3): a labelled region rendering root sections. It is also
 * the frame (SPEC §10.2, P7-D2, P7-D9): exactly the breakpoint's logical width, no inner
 * padding, no clipping, scaled down (never up) to fit the work area. Genuine content overflow
 * stays visible and scrollable.
 */
export function Canvas({ onScaleChange }: { onScaleChange?: (scale: number) => void }) {
  const rootIds = useEditor((s) => s.history.present.rootIds);
  const present = useEditor((s) => s.history.present);
  const selectedId = useEditor((s) => s.selection.selectedId);
  const breakpoint = useEditor((s) => s.ui.breakpoint);
  const preview = useEditor((s) => s.ui.mode === 'preview');
  const store = useEditorStore();
  const focus = useFocusRequest();
  const region = useRef<HTMLDivElement>(null);
  const sizer = useRef<HTMLDivElement>(null);
  const reportScale = useRef(onScaleChange);
  useLayoutEffect(() => {
    reportScale.current = onScaleChange;
  });

  // Fit on every breakpoint or mode change (synchronously, before paint and before the
  // layout restores the scroll position), and whenever the work area or the frame resizes:
  // window resizes, panels shown or hidden, content added or removed. UI only: no store
  // update, so no history entry and no autosave.
  useLayoutEffect(() => {
    const frame = region.current;
    const box = sizer.current;
    if (!frame || !box) return;
    const fit = () => reportScale.current?.(applyFit(frame, box, breakpoint));
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(fit);
    if (box.parentElement) observer.observe(box.parentElement);
    observer.observe(frame);
    return () => observer.disconnect();
  }, [breakpoint, preview]);

  // After a structural action, move focus to the selected node, or to the canvas when
  // nothing is selected (R2). Click selection and property edits never request focus.
  useLayoutEffect(() => {
    const requested = focus.consume();
    if (!requested || preview) return;
    const selector =
      requested === 'handle'
        ? `[data-drag-handle="${selectedId}"]`
        : `[data-node-id="${selectedId}"] [data-select-target]`;
    const target = selectedId ? region.current?.querySelector<HTMLElement>(selector) : null;
    (target ?? region.current)?.focus();
  }, [present, selectedId, focus, preview]);

  // Only a click on the canvas background (outside every node) deselects; never in preview,
  // where the selection is kept for the return to editing (P7-D5).
  const onBackgroundClick = (event: MouseEvent<HTMLDivElement>) => {
    if (!preview && (event.target as Element).closest('[data-node-id]') === null) {
      store.getState().select(null);
    }
  };

  return (
    <div ref={sizer} data-testid="canvas-sizer" style={{ marginInline: 'auto' }}>
      <div
        ref={region}
        role="region"
        aria-label="Canvas"
        tabIndex={-1}
        data-testid="canvas"
        className="aiwb-canvas"
        data-breakpoint={breakpoint}
        data-mode={preview ? 'preview' : 'edit'}
        onClick={onBackgroundClick}
        style={{
          // The page's default text styles, shared with the HTML export's body (P8-D2).
          ...PAGE_STYLE,
          width: frameWidth(breakpoint),
          transformOrigin: '0 0',
          padding: 0,
          overflow: 'visible',
          outline: 'none',
        }}
      >
        <style>{BASE_CSS}</style>
        {preview ? (
          <PreviewContent />
        ) : rootIds.length === 0 ? (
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
    </div>
  );
}
