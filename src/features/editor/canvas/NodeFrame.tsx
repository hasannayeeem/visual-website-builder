'use client';

import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  CopyOutlined,
  DeleteOutlined,
} from '@ant-design/icons';
import { Button, Space, Tooltip } from 'antd';
import { memo, type KeyboardEvent, type MouseEvent, type ReactNode } from 'react';
import { getNode } from '@/core/model/queries';
import type { Node, NodeId } from '@/core/model/schema';
import { registry } from '@/core/registry';
import { DROP_ZONE_ATTRIBUTE, zoneKey } from '../../dnd/dndIds';
import { DragHandle } from '../../dnd/DragHandle';
import { useDragState, useIsDragging } from '../../dnd/DragStateContext';
import type { Indicator } from '../../dnd/indicator';
import { useEditor, useEditorStore } from '../EditorProvider';
import { renderers } from '../renderers';
import { nodeLabel, selectTargetName } from './nodeLabel';
import { useNodeActions } from '../useNodeActions';

function NodeToolbar({ node, label }: { node: Node; label: string }) {
  const actions = useNodeActions();
  const dragging = useIsDragging(); // P6-D4: no document changes during a drag
  // Subscribing to the document keeps the disabled states current.
  useEditor((s) => s.history.present);
  const name = registry[node.type].label;
  const buttons = [
    {
      key: 'up',
      text: `Move ${name} up`,
      icon: <ArrowUpOutlined aria-hidden />,
      disabled: dragging || !actions.canMove(node.id, 'up'),
      onClick: () => actions.move(node.id, 'up'),
    },
    {
      key: 'down',
      text: `Move ${name} down`,
      icon: <ArrowDownOutlined aria-hidden />,
      disabled: dragging || !actions.canMove(node.id, 'down'),
      onClick: () => actions.move(node.id, 'down'),
    },
    {
      key: 'duplicate',
      text: `Duplicate ${name}`,
      icon: <CopyOutlined aria-hidden />,
      disabled: dragging,
      onClick: () => actions.duplicate(node.id),
    },
    {
      key: 'delete',
      text: `Delete ${name}`,
      icon: <DeleteOutlined aria-hidden />,
      disabled: dragging,
      onClick: () => actions.remove(node.id),
    },
  ];
  return (
    <div
      role="toolbar"
      aria-label={`${label} actions`}
      data-node-toolbar
      style={{ marginBottom: 4 }}
    >
      <Space size={4}>
        {buttons.map((button) => (
          <Tooltip key={button.key} title={button.text}>
            <Button
              size="small"
              aria-label={button.text}
              icon={button.icon}
              disabled={button.disabled}
              onClick={button.onClick}
              danger={button.key === 'delete'}
            />
          </Tooltip>
        ))}
      </Space>
    </div>
  );
}

const outline = (selected: boolean) => (selected ? '2px solid #1677ff' : '1px dashed #d9d9d9');

const INDICATOR = '#1677ff';

/** The insertion line, drawn with box-shadow so the layout never changes (P6-D3). */
function indicatorShadow(indicator: Indicator, id: NodeId): string | undefined {
  if (indicator?.kind !== 'edge' || indicator.nodeId !== id) return undefined;
  const sign = indicator.edge === 'before' ? -1 : 1;
  return indicator.axis === 'y'
    ? `0 ${sign * 4}px 0 0 ${INDICATOR}`
    : `${sign * 4}px 0 0 0 ${INDICATOR}`;
}

const zone = (key: string) => ({ [DROP_ZONE_ATTRIBUTE]: key });

/**
 * Editor chrome around one node (SPEC §4.5, R2). The select target, the node toolbar and
 * (for sections) the body are siblings, so there are no nested interactive elements.
 *
 * Memoized (P10, NFR-1/NFR-2): a frame re-renders only when its own store selections change,
 * not whenever the canvas re-renders. Without it, every edit re-rendered all frames and their
 * drag handles, which made edits on a 200-node page miss the 50 ms target.
 */
export const NodeFrame = memo(function NodeFrame({
  id,
  sectionIndex,
}: {
  id: NodeId;
  sectionIndex?: number;
}) {
  const node = useEditor((s) => getNode(s.history.present, id));
  const selected = useEditor((s) => s.selection.selectedId === id);
  const store = useEditorStore();
  const { indicator } = useDragState();
  if (!node) return null;

  const select = () => store.getState().select(id);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      select();
    }
  };
  const label = nodeLabel(node, sectionIndex);

  const selectTarget = (content: ReactNode) => (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={selectTargetName(node, sectionIndex)}
      data-select-target
      onClick={select}
      onKeyDown={onKeyDown}
      style={{ outline: outline(selected), outlineOffset: 2, cursor: 'pointer' }}
    >
      {content}
    </div>
  );

  const shadow = indicatorShadow(indicator, node.id);
  const frameProps = {
    'data-node-id': node.id,
    'data-node-type': node.type,
    'data-testid': 'canvas-node',
    'data-selected': selected || undefined,
    'data-drop-indicator': shadow ? true : undefined,
  };
  const handleRow = (content: ReactNode, extra?: Record<string, string>) => (
    <div {...extra} style={{ display: 'flex', alignItems: 'flex-start', gap: 4 }}>
      <DragHandle id={node.id} label={label} />
      <div style={{ flex: 1, minWidth: 0 }}>{content}</div>
    </div>
  );

  if (node.type === 'section') {
    const Section = renderers.section;
    // Only clicks on this section's own background select it: clicks on child nodes or on
    // the toolbar never bubble into a parent selection (R2).
    const onBackgroundClick = (event: MouseEvent<HTMLDivElement>) => {
      const target = event.target as Element;
      if (target.closest('[data-node-toolbar]')) return;
      if (target.closest('[data-node-id]') === event.currentTarget) select();
    };
    const inside = indicator?.kind === 'inside' && indicator.sectionId === node.id;
    return (
      <div {...frameProps} onClick={onBackgroundClick}>
        {handleRow(
          selectTarget(
            <div style={{ fontSize: 12, color: '#595959', padding: '2px 6px' }}>{label}</div>,
          ),
          zone(zoneKey({ kind: 'section-header', sectionId: node.id })),
        )}
        {selected && <NodeToolbar node={node} label={label} />}
        <div
          {...zone(zoneKey({ kind: 'section-body', sectionId: node.id }))}
          data-drop-indicator={inside || undefined}
          style={{ boxShadow: inside ? `inset 0 0 0 2px ${INDICATOR}` : undefined }}
        >
          <Section node={node}>
            {node.children.length === 0 ? (
              <p style={{ color: '#595959', margin: 0 }}>
                Empty section — add a component from the library.
              </p>
            ) : (
              node.children.map((childId) => <NodeFrame key={childId} id={childId} />)
            )}
          </Section>
        </div>
      </div>
    );
  }

  const Renderer = renderers[node.type] as (props: { node: Node }) => ReactNode;
  return (
    <div
      {...frameProps}
      {...zone(zoneKey({ kind: 'leaf', id: node.id }))}
      style={{ boxShadow: shadow }}
    >
      {selected && <NodeToolbar node={node} label={label} />}
      {handleRow(selectTarget(<Renderer node={node} />))}
    </div>
  );
});
