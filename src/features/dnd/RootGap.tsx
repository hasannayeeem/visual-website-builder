'use client';

import type { ReactNode } from 'react';
import { DROP_ZONE_ATTRIBUTE, zoneKey } from './dndIds';
import { useDragState } from './DragStateContext';

const GAP = 12;

/**
 * Root drop zone above, between and below Sections (P6-D2). Always rendered at a fixed
 * height, so the layout never shifts during a drag and hit-testing stays stable (P6-D3).
 */
export function RootGap({ index, children }: { index: number; children?: ReactNode }) {
  const { indicator } = useDragState();
  const active = indicator?.kind === 'gap' && indicator.index === index;
  return (
    <div
      {...{ [DROP_ZONE_ATTRIBUTE]: zoneKey({ kind: 'root-gap', index }) }}
      data-drop-indicator={active || undefined}
      style={{
        minHeight: GAP,
        display: 'flex',
        alignItems: 'center',
        boxShadow: active ? 'inset 0 0 0 2px #1677ff' : undefined,
        borderRadius: 4,
      }}
    >
      {children}
    </div>
  );
}
