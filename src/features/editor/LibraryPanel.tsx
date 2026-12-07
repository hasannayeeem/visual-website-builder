'use client';

import { useDraggable } from '@dnd-kit/core';
import { Button, Flex, Typography } from 'antd';
import { COMPONENT_TYPES, type ComponentType } from '@/core/components/types';
import { registry } from '@/core/registry';
import { libraryDraggableId } from '../dnd/dndIds';
import { useDragState } from '../dnd/DragStateContext';
import { useController, useEditor } from './EditorProvider';
import { icons } from './library/icons';
import { useNodeActions } from './useNodeActions';

/**
 * One library item: click (or Enter/Space) adds at the SPEC §8.5 position; a pointer drag
 * adds at the drop position (FR-2). Dragging is pointer-only (P6-D5): keyboard users add
 * with click-to-add and then move with the node's drag handle.
 */
function LibraryItem({ type, ready }: { type: ComponentType; ready: boolean }) {
  const actions = useNodeActions();
  const { isDragging, libraryClickGuard } = useDragState();
  const id = libraryDraggableId(type);
  const label = registry[type].label;
  // Never draggable in preview (P7-D5), in addition to the hidden, inert panel.
  const editing = useEditor((s) => s.ui.mode === 'edit');
  const { listeners, setNodeRef } = useDraggable({
    id,
    data: { label },
    disabled: !ready || !editing,
  });
  return (
    <Button
      ref={setNodeRef}
      block
      icon={icons[type]}
      aria-label={`Add ${label}`}
      data-testid={`library-item-${type}`}
      disabled={!ready || isDragging}
      // Only the pointer listener: library items are pointer-draggable only (P6-D5).
      onPointerDown={(event) => listeners?.onPointerDown?.(event)}
      onClick={() => {
        // The click that can follow a drag of this item never adds a second node.
        if (libraryClickGuard.consume(id)) return;
        actions.add(type);
      }}
      style={{ justifyContent: 'flex-start', touchAction: 'none' }}
    >
      {label}
    </Button>
  );
}

/** Component library (FR-1, FR-2). */
export function LibraryPanel() {
  const ready = useController() !== null;
  return (
    <div style={{ padding: 16 }}>
      <Typography.Title level={2} style={{ fontSize: 14, marginTop: 0 }}>
        Components
      </Typography.Title>
      <Flex vertical gap={8}>
        {COMPONENT_TYPES.map((type) => (
          <LibraryItem key={type} type={type} ready={ready} />
        ))}
      </Flex>
    </div>
  );
}
