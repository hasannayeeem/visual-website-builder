'use client';

import { HolderOutlined } from '@ant-design/icons';
import { useDraggable } from '@dnd-kit/core';
import { Button, Tooltip } from 'antd';
import type { NodeId } from '@/core/model/schema';

/**
 * The drag handle of a canvas node (SPEC §8.2, P6-D5): a real button, so pointer and
 * keyboard users get the same control. Space/Enter pick it up; arrows choose the slot.
 */
export function DragHandle({ id, label }: { id: NodeId; label: string }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef } = useDraggable({
    id,
    data: { label },
  });
  const text = `Drag ${label}`;
  return (
    <Tooltip title={text}>
      <Button
        ref={(element) => {
          setNodeRef(element);
          setActivatorNodeRef(element);
        }}
        {...attributes}
        {...listeners}
        size="small"
        type="text"
        aria-label={text}
        data-drag-handle={id}
        icon={<HolderOutlined aria-hidden />}
        style={{ cursor: 'grab', touchAction: 'none', flex: 'none' }}
      />
    </Tooltip>
  );
}
