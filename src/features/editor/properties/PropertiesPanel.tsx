'use client';

import { ArrowDownOutlined, ArrowUpOutlined } from '@ant-design/icons';
import { Button, Form, Space, Typography } from 'antd';
import type { PropertyField, PropertyGroup } from '@/core/components/types';
import { TEXT_LIMITS } from '@/core/model/limits';
import { adjacentPlacement } from '@/core/model/placement';
import { getNode } from '@/core/model/queries';
import type { NodeId } from '@/core/model/schema';
import { registry } from '@/core/registry';
import { useIsDragging } from '../../dnd/DragStateContext';
import { useEditor } from '../EditorProvider';
import { useNodeActions } from '../useNodeActions';
import { FieldControl } from './FieldControl';

const GROUPS: readonly { id: PropertyGroup; title: string }[] = [
  { id: 'content', title: 'Content' },
  { id: 'typography', title: 'Typography' },
  { id: 'color', title: 'Color' },
  { id: 'spacing', title: 'Spacing' },
  { id: 'alignment', title: 'Alignment' },
];

const PAGE_FIELDS: readonly PropertyField[] = [
  {
    kind: 'text',
    key: 'title',
    label: 'Page title',
    group: 'content',
    maxLength: TEXT_LIMITS.pageTitle,
  },
  {
    kind: 'textarea',
    key: 'description',
    label: 'Description',
    group: 'content',
    maxLength: TEXT_LIMITS.pageDescription,
  },
  { kind: 'text', key: 'lang', label: 'Language', group: 'content', maxLength: 35 },
];

/** Move up/down for the selected node (SPEC §8.5: node toolbar and properties panel). */
function MoveButtons({ id, label }: { id: NodeId; label: string }) {
  const actions = useNodeActions();
  // Boolean selectors: re-render only when a move becomes possible or impossible.
  const canUp = useEditor((s) => adjacentPlacement(s.history.present, id, 'up') !== null);
  const canDown = useEditor((s) => adjacentPlacement(s.history.present, id, 'down') !== null);
  const dragging = useIsDragging(); // P6-D4
  return (
    <Space role="group" aria-label={`Move ${label}`} size={4} style={{ marginBottom: 12 }}>
      <Button
        size="small"
        icon={<ArrowUpOutlined aria-hidden />}
        disabled={dragging || !canUp}
        onClick={() => actions.move(id, 'up')}
        aria-label={`Move ${label} up`}
      >
        Up
      </Button>
      <Button
        size="small"
        icon={<ArrowDownOutlined aria-hidden />}
        disabled={dragging || !canDown}
        onClick={() => actions.move(id, 'down')}
        aria-label={`Move ${label} down`}
      >
        Down
      </Button>
    </Space>
  );
}

/** Page settings (FR-10), shown when nothing is selected. */
export function PageSettingsForm() {
  return (
    <section aria-labelledby="page-settings-title">
      <Typography.Title id="page-settings-title" level={2} style={{ fontSize: 16 }}>
        Page settings
      </Typography.Title>
      {PAGE_FIELDS.map((field) => (
        <FieldControl key={`page:${field.key}`} target={{ kind: 'page' }} field={field} />
      ))}
    </section>
  );
}

/** Properties of the selected node, generated from its definition (FR-8, FR-9). */
export function PropertiesPanel() {
  // Only the selected node's id and type (primitives): the panel's structure depends on nothing
  // else, so a property edit does not re-render it and every field (P10, NFR-1). Each field
  // subscribes to its own value.
  const selectedId = useEditor((s) => s.selection.selectedId);
  const type = useEditor((s) =>
    s.selection.selectedId ? getNode(s.history.present, s.selection.selectedId)?.type : undefined,
  );
  const node = selectedId !== null && type !== undefined ? { id: selectedId, type } : undefined;
  // P6-D4: every property field is read-only while a drag is active.
  const dragging = useIsDragging();

  return (
    <Form layout="vertical" component={false} disabled={dragging}>
      <div style={{ padding: 16 }}>
        {node ? (
          <section aria-labelledby="node-properties-title">
            <Typography.Title id="node-properties-title" level={2} style={{ fontSize: 16 }}>
              {registry[node.type].label} properties
            </Typography.Title>
            <MoveButtons id={node.id} label={registry[node.type].label} />
            {GROUPS.map((group) => {
              const fields = registry[node.type].fields.filter((f) => f.group === group.id);
              if (fields.length === 0) return null;
              return (
                <div key={group.id}>
                  <Typography.Title level={3} style={{ fontSize: 13, color: '#595959' }}>
                    {group.title}
                  </Typography.Title>
                  {fields.map((field) => (
                    // Keyed by node and field: a selection change remounts and drops drafts (R3).
                    <FieldControl
                      key={`${node.id}:${field.key}`}
                      target={{ kind: 'node', nodeId: node.id }}
                      field={field}
                    />
                  ))}
                </div>
              );
            })}
          </section>
        ) : (
          <PageSettingsForm />
        )}
      </div>
    </Form>
  );
}
