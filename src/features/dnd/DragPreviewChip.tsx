'use client';

import { StopOutlined } from '@ant-design/icons';

/** The pointer-drag overlay (P6-D3). Visual only: screen readers get the announcements. */
export function DragPreviewChip({ label, allowed }: { label: string; allowed: boolean }) {
  return (
    <div
      aria-hidden
      data-testid="drag-overlay"
      data-allowed={allowed}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 8,
        padding: '4px 10px',
        background: '#fff',
        color: allowed ? '#262626' : '#cf1322',
        border: `2px solid ${allowed ? '#1677ff' : '#cf1322'}`,
        borderRadius: 6,
        boxShadow: '0 4px 12px rgba(0, 0, 0, 0.15)',
        cursor: allowed ? 'grabbing' : 'not-allowed',
        whiteSpace: 'nowrap',
        maxWidth: 280,
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}
    >
      {!allowed && <StopOutlined />}
      <span>{allowed ? label : `${label} — Not allowed here`}</span>
    </div>
  );
}
