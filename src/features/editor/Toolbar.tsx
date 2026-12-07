'use client';

import {
  CopyOutlined,
  DeleteOutlined,
  FileAddOutlined,
  RedoOutlined,
  UndoOutlined,
} from '@ant-design/icons';
import { Button, Divider, Space } from 'antd';
import type { ReactNode } from 'react';
import { canRedo, canUndo } from '@/core/history/history';
import { useIsDragging } from '../dnd/DragStateContext';
import { useEditor, useEditorStore, useFocusRequest } from './EditorProvider';
import { useEditAction } from './useEditAction';
import { useGuardedConfirm } from './useGuardedConfirm';
import { useNodeActions } from './useNodeActions';

/** Main editor toolbar (FR-4, FR-5, FR-11, FR-19). `extra` hosts import/export actions. */
export function Toolbar({ extra }: { extra?: ReactNode }) {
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
    <div role="toolbar" aria-label="Editor actions">
      <Space wrap size={4}>
        <Button
          icon={<UndoOutlined aria-hidden />}
          disabled={dragging || !undoable}
          onClick={actions.undo}
          data-testid="toolbar-undo"
        >
          Undo
        </Button>
        <Button
          icon={<RedoOutlined aria-hidden />}
          disabled={dragging || !redoable}
          onClick={actions.redo}
          data-testid="toolbar-redo"
        >
          Redo
        </Button>
        <Divider orientation="vertical" />
        <Button
          icon={<CopyOutlined aria-hidden />}
          disabled={dragging || !selectedId}
          onClick={() => selectedId && actions.duplicate(selectedId)}
        >
          Duplicate
        </Button>
        <Button
          icon={<DeleteOutlined aria-hidden />}
          danger
          disabled={dragging || !selectedId}
          onClick={() => selectedId && actions.remove(selectedId)}
        >
          Delete
        </Button>
        <Divider orientation="vertical" />
        {extra}
        <Button icon={<FileAddOutlined aria-hidden />} disabled={dragging} onClick={reset}>
          New page
        </Button>
      </Space>
    </div>
  );
}
