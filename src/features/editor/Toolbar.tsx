'use client';

import {
  CopyOutlined,
  EyeOutlined,
  DeleteOutlined,
  FileAddOutlined,
  RedoOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import { Button, Space, Tooltip } from 'antd';
import type { ReactNode } from 'react';
import { canRedo, canUndo } from '@/core/history/history';
import { useIsDragging } from '../dnd/DragStateContext';
import { useEditor, useEditorStore, useFocusRequest } from './EditorProvider';
import { HeaderBar } from './HeaderBar';
import { useEditAction } from './useEditAction';
import { useGuardedConfirm } from './useGuardedConfirm';
import { BreakpointSelector } from './preview/BreakpointSelector';
import { useNodeActions } from './useNodeActions';

/**
 * Main editor toolbar (FR-4, FR-5, FR-11, FR-19) in three header groups: title and the
 * icon-only history and node actions | width selector | file actions and Preview.
 * Icon-only buttons keep their accessible names through `aria-label`; the tooltip adds the
 * shortcut (SPEC §7). `extra` hosts the import/export actions.
 */
export function Toolbar({
  title,
  extra,
  onPreview,
}: {
  /** The application title, shown first in the start group. */
  title?: ReactNode;
  extra?: ReactNode;
  /** Enters preview mode; the layout passes one that saves the scroll position first (P7-D6). */
  onPreview?: () => void;
}) {
  const store = useEditorStore();
  const actions = useNodeActions();
  const focus = useFocusRequest();
  const run = useEditAction();
  const guardedConfirm = useGuardedConfirm();
  const undoable = useEditor((s) => canUndo(s.history));
  const redoable = useEditor((s) => canRedo(s.history));
  const selectedId = useEditor((s) => s.selection.selectedId);
  const dragging = useIsDragging(); // P6-D4: no document changes during a drag

  const reset = () =>
    void guardedConfirm(
      {
        title: 'Start a new page?',
        content: 'This replaces the current page and clears undo history. It cannot be undone.',
        okText: 'Start new page',
        danger: true,
      },
      () => store.getState().history.present,
      Object.is,
      () =>
        run(() => {
          store.getState().resetDocument();
          focus.request();
        }),
    );

  return (
    <HeaderBar
      label="Editor actions"
      start={
        <>
          {title}
          <Space.Compact>
            <Tooltip title="Undo (Ctrl/⌘ + Z)">
              <Button
                aria-label="Undo"
                icon={<UndoOutlined aria-hidden />}
                disabled={dragging || !undoable}
                onClick={actions.undo}
                data-testid="toolbar-undo"
              />
            </Tooltip>
            <Tooltip title="Redo (Ctrl/⌘ + Shift + Z)">
              <Button
                aria-label="Redo"
                icon={<RedoOutlined aria-hidden />}
                disabled={dragging || !redoable}
                onClick={actions.redo}
                data-testid="toolbar-redo"
              />
            </Tooltip>
          </Space.Compact>
          <Space.Compact>
            <Tooltip title="Duplicate (Ctrl/⌘ + D)">
              <Button
                aria-label="Duplicate"
                icon={<CopyOutlined aria-hidden />}
                disabled={dragging || !selectedId}
                onClick={() => selectedId && actions.duplicate(selectedId)}
              />
            </Tooltip>
            <Tooltip title="Delete (Delete)">
              <Button
                aria-label="Delete"
                icon={<DeleteOutlined aria-hidden />}
                danger
                disabled={dragging || !selectedId}
                onClick={() => selectedId && actions.remove(selectedId)}
              />
            </Tooltip>
          </Space.Compact>
        </>
      }
      center={<BreakpointSelector />}
      end={
        <>
          {extra}
          <Button icon={<FileAddOutlined aria-hidden />} disabled={dragging} onClick={reset}>
            New page
          </Button>
          <Button
            type="primary"
            icon={<EyeOutlined aria-hidden />}
            disabled={dragging}
            data-testid="toolbar-preview"
            onClick={onPreview ?? (() => store.getState().setMode('preview'))}
          >
            Preview
          </Button>
        </>
      }
    />
  );
}
