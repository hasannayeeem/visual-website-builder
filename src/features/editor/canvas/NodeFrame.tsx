'use client';

import {
  ArrowDownOutlined,
  ArrowUpOutlined,
  CopyOutlined,
  DeleteOutlined,
} from '@ant-design/icons';
import { Button, Space, Tooltip } from 'antd';
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { getNode } from '@/core/model/queries';
import type { Node, NodeId } from '@/core/model/schema';
import { registry } from '@/core/registry';
import { useEditor, useEditorStore } from '../EditorProvider';
import { renderers } from '../renderers';
import { useNodeActions } from '../useNodeActions';

const SUMMARY_MAX = 40;

function summary(node: Node): string {
  const text =
    node.type === 'heading' || node.type === 'text'
      ? node.props.text
      : node.type === 'button'
        ? node.props.label
        : node.type === 'image'
          ? node.props.alt
          : '';
  const trimmed = text.trim().replace(/\s+/g, ' ');
  if (!trimmed) return '(empty)';
  return trimmed.length > SUMMARY_MAX ? `${trimmed.slice(0, SUMMARY_MAX)}…` : trimmed;
}

function NodeToolbar({ node, label }: { node: Node; label: string }) {
  const actions = useNodeActions();
  // Subscribing to the document keeps the disabled states current.
  useEditor((s) => s.history.present);
  const name = registry[node.type].label;
  const buttons = [
    {
      key: 'up',
      text: `Move ${name} up`,
      icon: <ArrowUpOutlined aria-hidden />,
      disabled: !actions.canMove(node.id, 'up'),
      onClick: () => actions.move(node.id, 'up'),
    },
    {
      key: 'down',
      text: `Move ${name} down`,
      icon: <ArrowDownOutlined aria-hidden />,
      disabled: !actions.canMove(node.id, 'down'),
      onClick: () => actions.move(node.id, 'down'),
    },
    {
      key: 'duplicate',
      text: `Duplicate ${name}`,
      icon: <CopyOutlined aria-hidden />,
      disabled: false,
      onClick: () => actions.duplicate(node.id),
    },
    {
      key: 'delete',
      text: `Delete ${name}`,
      icon: <DeleteOutlined aria-hidden />,
      disabled: false,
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

/**
 * Editor chrome around one node (SPEC §4.5, R2). The select target, the node toolbar and
 * (for sections) the body are siblings, so there are no nested interactive elements.
 */
export function NodeFrame({ id, sectionIndex }: { id: NodeId; sectionIndex?: number }) {
  const node = useEditor((s) => getNode(s.history.present, id));
  const selected = useEditor((s) => s.selection.selectedId === id);
  const store = useEditorStore();
  if (!node) return null;

  const select = () => store.getState().select(id);
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      select();
    }
  };
  const label =
    node.type === 'section'
      ? `Section ${(sectionIndex ?? 0) + 1}`
      : `${registry[node.type].label}: ${summary(node)}`;

  const selectTarget = (content: ReactNode) => (
    <div
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      aria-label={label}
      data-select-target
      onClick={select}
      onKeyDown={onKeyDown}
      style={{ outline: outline(selected), outlineOffset: 2, cursor: 'pointer' }}
    >
      {content}
    </div>
  );

  const frameProps = {
    'data-node-id': node.id,
    'data-node-type': node.type,
    'data-testid': 'canvas-node',
    'data-selected': selected || undefined,
  };

  if (node.type === 'section') {
    const Section = renderers.section;
    // Only clicks on this section's own background select it: clicks on child nodes or on
    // the toolbar never bubble into a parent selection (R2).
    const onBackgroundClick = (event: MouseEvent<HTMLDivElement>) => {
      const target = event.target as Element;
      if (target.closest('[data-node-toolbar]')) return;
      if (target.closest('[data-node-id]') === event.currentTarget) select();
    };
    return (
      <div {...frameProps} onClick={onBackgroundClick} style={{ marginBottom: 12 }}>
        {selectTarget(
          <div style={{ fontSize: 12, color: '#595959', padding: '2px 6px' }}>{label}</div>,
        )}
        {selected && <NodeToolbar node={node} label={label} />}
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
    );
  }

  const Renderer = renderers[node.type] as (props: { node: Node }) => ReactNode;
  return (
    <div {...frameProps}>
      {selected && <NodeToolbar node={node} label={label} />}
      {selectTarget(<Renderer node={node} />)}
    </div>
  );
}
