'use client';

import { Alert, Button, Typography } from 'antd';
import { useLayoutEffect, useRef, type FocusEvent } from 'react';
import type { Issue, IssueSeverity } from '@/core/inspector/types';
import { getNode } from '@/core/model/queries';
import type { NodeId, PageDocument } from '@/core/model/schema';
import { nodeLabel } from '../editor/canvas/nodeLabel';
import { useEditor, useEditorStore, useInspectorController } from '../editor/EditorProvider';

const GROUPS: readonly {
  severity: IssueSeverity;
  title: string;
  label: string;
  count: (n: number) => string;
}[] = [
  {
    severity: 'error',
    title: 'Errors',
    label: 'Error',
    count: (n) => `${n} error${n === 1 ? '' : 's'}`,
  },
  {
    severity: 'warning',
    title: 'Warnings',
    label: 'Warning',
    count: (n) => `${n} warning${n === 1 ? '' : 's'}`,
  },
  { severity: 'info', title: 'Info', label: 'Info', count: (n) => `${n} info` },
];

/** The node an issue points at, if it still exists in the current document. */
function target(
  present: PageDocument,
  nodeId: NodeId | null,
): { id: NodeId; label: string } | null {
  if (nodeId === null) return null;
  const node = getNode(present, nodeId);
  if (!node) return null;
  return { id: nodeId, label: nodeLabel(node, present.rootIds.indexOf(nodeId)) };
}

const TEXT = '#262626';
const SECONDARY = '#595959';

/**
 * Inspector results (SPEC §12.2, FR-21, FR-22). Messages, help and node labels are rendered as
 * React text only (P9-D7). Activating a node issue selects the node and scrolls it into view; focus
 * stays on the issue (P9-D7′).
 */
export function InspectorPanel() {
  const store = useEditorStore();
  const controller = useInspectorController();
  const { issues, running, forDocument, failed } = useEditor((s) => s.inspector);
  const present = useEditor((s) => s.history.present);
  const summaryRef = useRef<HTMLParagraphElement>(null);
  const focusedIssue = useRef<string | null>(null);

  // If the focused issue disappeared in a re-run, focus would fall to <body>: move it to the
  // summary instead, so keyboard users keep their place in the panel.
  useLayoutEffect(() => {
    const focused = focusedIssue.current;
    if (focused === null) return;
    const stillThere = issues.some(
      (issue) => issue.id === focused && target(present, issue.nodeId),
    );
    if (stillThere) return;
    focusedIssue.current = null;
    const active = document.activeElement;
    if (active === null || active === document.body) summaryRef.current?.focus();
  }, [issues, present]);

  const onIssueBlur = (event: FocusEvent<HTMLButtonElement>) => {
    const element = event.currentTarget;
    // A blur caused by removal keeps the record for the effect above; a real move clears it.
    queueMicrotask(() => {
      if (element.isConnected) focusedIssue.current = null;
    });
  };

  const activate = (nodeId: NodeId) => {
    store.getState().select(nodeId);
    // The node's canvas element exists whether or not it is selected (selection only adds its
    // outline), so it is scrolled now rather than in a later frame. Node IDs match
    // ^[A-Za-z0-9_-]+$ (SPEC §3.1), so the ID is safe inside the attribute selector.
    document
      .querySelector<HTMLElement>(`[data-node-id="${nodeId}"]`)
      ?.scrollIntoView?.({ block: 'nearest' });
  };

  const counts = GROUPS.map((group) => ({
    group,
    items: issues.filter((issue) => issue.severity === group.severity),
  }));
  const summary = running
    ? 'Inspecting…'
    : failed
      ? 'Inspection failed'
      : forDocument === null
        ? 'Not inspected yet'
        : issues.length === 0
          ? 'No issues found'
          : counts
              .filter(({ items }) => items.length > 0)
              .map(({ group, items }) => group.count(items.length))
              .join(', ');

  const renderIssue = (issue: Issue, label: string) => {
    const node = target(present, issue.nodeId);
    const content = (
      <>
        <span style={{ display: 'block', color: TEXT }}>
          <strong>{label}:</strong> {issue.message}
        </span>
        <span style={{ display: 'block', color: SECONDARY, fontSize: 12 }}>
          {issue.nodeId === null ? 'Page' : (node?.label ?? 'Removed node')}
        </span>
        {issue.help ? (
          <span style={{ display: 'block', color: SECONDARY, fontSize: 12 }}>{issue.help}</span>
        ) : null}
      </>
    );
    const box = {
      display: 'block',
      width: '100%',
      textAlign: 'start' as const,
      padding: '8px 10px',
      border: '1px solid #f0f0f0',
      borderRadius: 6,
      background: '#fff',
      font: 'inherit',
      fontSize: 13,
      lineHeight: 1.4,
    };
    return (
      <li key={issue.id} style={{ marginBottom: 6 }}>
        {node ? (
          <button
            type="button"
            data-testid="inspector-issue"
            data-issue-id={issue.id}
            style={{ ...box, cursor: 'pointer' }}
            onClick={() => activate(node.id)}
            onFocus={() => {
              focusedIssue.current = issue.id;
            }}
            onBlur={onIssueBlur}
          >
            {content}
          </button>
        ) : (
          <div style={box} data-issue-id={issue.id}>
            {content}
          </div>
        )}
      </li>
    );
  };

  return (
    <div data-testid="inspector-panel" style={{ padding: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
        <Typography.Title level={2} style={{ fontSize: 16, margin: 0, flex: 1 }}>
          Issues
        </Typography.Title>
        <Button size="small" onClick={() => controller?.runNow()}>
          Run
        </Button>
      </div>
      <p
        ref={summaryRef}
        tabIndex={-1}
        data-testid="inspector-summary"
        style={{ margin: '0 0 12px', color: TEXT }}
      >
        {summary}
      </p>
      {failed ? (
        <div data-testid="inspector-failed" style={{ marginBottom: 12 }}>
          <Alert
            type="warning"
            showIcon
            title="The last inspection failed. These results may be out of date."
          />
        </div>
      ) : null}
      {counts
        .filter(({ items }) => items.length > 0)
        .map(({ group, items }) => (
          <section key={group.severity} style={{ marginBottom: 12 }}>
            <Typography.Title level={3} style={{ fontSize: 13, color: SECONDARY }}>
              {group.title} ({items.length})
            </Typography.Title>
            <ul aria-label={group.title} style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {items.map((issue) => renderIssue(issue, group.label))}
            </ul>
          </section>
        ))}
    </div>
  );
}
