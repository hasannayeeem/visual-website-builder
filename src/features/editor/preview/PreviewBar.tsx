'use client';

import { CloseOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import type { ReactNode } from 'react';
import { useEditorStore } from '../EditorProvider';
import { HeaderBar } from '../HeaderBar';
import { BreakpointSelector } from './BreakpointSelector';

/** The header in preview mode (SPEC §10.5): title | breakpoint selector | "Exit preview". */
export function PreviewBar({ title }: { title?: ReactNode }) {
  const store = useEditorStore();
  return (
    <HeaderBar
      label="Preview actions"
      start={title}
      center={<BreakpointSelector />}
      end={
        <Button
          icon={<CloseOutlined aria-hidden />}
          data-testid="preview-exit"
          onClick={() => store.getState().setMode('edit')}
        >
          Exit preview
        </Button>
      }
    />
  );
}
