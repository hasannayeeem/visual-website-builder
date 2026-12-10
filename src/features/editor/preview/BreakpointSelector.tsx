'use client';

import { DesktopOutlined, MobileOutlined, TabletOutlined } from '@ant-design/icons';
import { Radio, Tooltip } from 'antd';
import type { ComponentType } from 'react';
import type { Breakpoint } from '@/state/editorStore';
import { useIsDragging } from '../../dnd/DragStateContext';
import { useEditor, useEditorStore } from '../EditorProvider';
import { BREAKPOINTS } from './breakpoints';

const ICONS: Record<Breakpoint, ComponentType<{ 'aria-label'?: string }>> = {
  desktop: DesktopOutlined,
  tablet: TabletOutlined,
  mobile: MobileOutlined,
};

/**
 * Desktop / Tablet / Mobile (FR-13, approved P7-D7). A radio group: one tab stop, arrow keys
 * switch. Each option is a device icon whose label ("Desktop", …) names the radio; the tooltip
 * adds the frame width. Disabled during a drag so the layout never changes under an active
 * drag. Changing the breakpoint is UI state: no history entry, no autosave (SPEC §6.2).
 */
export function BreakpointSelector() {
  const store = useEditorStore();
  const breakpoint = useEditor((s) => s.ui.breakpoint);
  const dragging = useIsDragging();
  return (
    <Radio.Group
      aria-label="Preview width"
      optionType="button"
      value={breakpoint}
      disabled={dragging}
      onChange={(event) => {
        const next = BREAKPOINTS.find(({ id }) => id === event.target.value);
        if (next) store.getState().setBreakpoint(next.id);
      }}
    >
      {BREAKPOINTS.map(({ id, label, width }) => {
        const Icon = ICONS[id];
        return (
          <Tooltip key={id} title={`${label} (${width} px)`}>
            {/* An explicit name on the radio itself: AntD gives the input `aria-describedby`
                while the tooltip is open, and an icon-only label then reads as no label at
                all (axe `label-title-only`, found in P10). */}
            <Radio.Button value={id} aria-label={label}>
              <Icon aria-label={label} />
            </Radio.Button>
          </Tooltip>
        );
      })}
    </Radio.Group>
  );
}
