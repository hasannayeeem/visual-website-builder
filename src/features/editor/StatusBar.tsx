'use client';

import { Typography } from 'antd';
import type { PersistenceStatus } from '@/core/persistence/startup';
import { useEditor } from './EditorProvider';

const LABELS: Record<PersistenceStatus, string> = {
  idle: 'Not saved yet',
  dirty: 'Unsaved changes',
  saving: 'Saving…',
  saved: 'All changes saved',
  error: 'Save failed',
  disabled: 'Autosave off',
};

/** Save status (FR-15), announced politely to assistive technology. */
export function StatusBar() {
  const status = useEditor((s) => s.persistence.status);
  const error = useEditor((s) => s.persistence.error);
  const text = status === 'error' && error ? `${LABELS.error} — ${error.message}` : LABELS[status];
  return (
    <div role="status" aria-live="polite" style={{ padding: '4px 16px' }}>
      <Typography.Text
        type={status === 'error' ? 'danger' : undefined}
        style={status === 'error' ? undefined : { color: '#595959' }}
      >
        {text}
      </Typography.Text>
    </div>
  );
}
