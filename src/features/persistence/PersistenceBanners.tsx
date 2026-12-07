'use client';

import { Alert, Button, Space } from 'antd';
import { useState } from 'react';
import type { PersistenceNotice } from '@/core/persistence/startup';
import { BACKUP_KEY_PREFIX } from '@/core/persistence/storage';
import { useIsDragging } from '../dnd/DragStateContext';
import { useEditor } from '../editor/EditorProvider';
import { usePersistenceActions } from './usePersistenceActions';

type Actions = ReturnType<typeof usePersistenceActions>;

/** Backups are removed only by explicit, confirmed user action (P4-D6). */
function BackupList({ actions }: { actions: Actions }) {
  const [keys, setKeys] = useState(() => actions.listBackups());
  const refresh = () => setKeys(actions.listBackups());
  const dragging = useIsDragging(); // P6-D4: no data changes during a drag
  // A plain list: AntD's `List` is deprecated in v6 and its suggested replacement `Listy` is a
  // virtualised list, unnecessary for a handful of backups.
  if (keys.length === 0) return <p style={{ margin: '8px 0 0' }}>No backups</p>;
  return (
    <ul aria-label="Backups" style={{ listStyle: 'none', margin: '8px 0 0', padding: 0 }}>
      {keys.map((key) => {
        const name = key.slice(BACKUP_KEY_PREFIX.length);
        return (
          <li key={key} style={{ padding: '4px 0' }}>
            <Space wrap size={8}>
              <span>Backup {name}</span>
              <Button size="small" onClick={() => actions.downloadStored(key)}>
                Download
              </Button>
              <Button
                size="small"
                danger
                aria-label={`Delete backup ${name}`}
                disabled={dragging}
                onClick={() => actions.removeBackup(key, refresh)}
              >
                Delete
              </Button>
            </Space>
          </li>
        );
      })}
    </ul>
  );
}

function RecoveredBanner({
  notice,
  actions,
}: {
  notice: Extract<PersistenceNotice, { kind: 'recovered' }>;
  actions: Actions;
}) {
  const [showBackups, setShowBackups] = useState(false);
  const count =
    notice.backupCount === null
      ? ''
      : ` There ${notice.backupCount === 1 ? 'is 1 backup' : `are ${notice.backupCount} backups`}.`;
  return (
    <Alert
      type="warning"
      showIcon
      title="Your previously saved page could not be loaded"
      description={
        <>
          <p style={{ margin: 0 }}>
            It was kept as a backup in this browser and a new page was started.{count}
          </p>
          {showBackups && <BackupList actions={actions} />}
        </>
      }
      action={
        <Space orientation="vertical">
          <Button size="small" onClick={() => actions.downloadStored(notice.backupKey)}>
            Download backup
          </Button>
          <Button size="small" onClick={() => setShowBackups((shown) => !shown)}>
            Manage backups
          </Button>
          <Button size="small" type="text" onClick={actions.dismissNotice}>
            Dismiss
          </Button>
        </Space>
      }
    />
  );
}

function NoticeBanner({ notice, actions }: { notice: PersistenceNotice; actions: Actions }) {
  const dragging = useIsDragging();
  switch (notice.kind) {
    case 'recovered':
      return <RecoveredBanner notice={notice} actions={actions} />;
    case 'unsupportedVersion':
      return (
        <Alert
          type="error"
          showIcon
          title="This page was saved by a newer version of the editor"
          description={`It uses schema ${notice.version}; this editor supports schema ${notice.supported}. Autosave is off so the stored page is not overwritten.`}
          action={
            <Space orientation="vertical">
              <Button size="small" onClick={() => actions.downloadStored()}>
                Download stored data
              </Button>
              <Button size="small" danger disabled={dragging} onClick={actions.discardStoredData}>
                Discard stored data and start fresh
              </Button>
            </Space>
          }
        />
      );
    case 'backupFailed':
      return (
        <Alert
          type="error"
          showIcon
          title="Your saved page could not be loaded or backed up"
          description="Autosave is off so nothing is overwritten. Download the stored data to keep it."
          action={
            <Space orientation="vertical">
              <Button size="small" onClick={() => actions.downloadStored()}>
                Download stored data
              </Button>
              <Button size="small" danger disabled={dragging} onClick={actions.resetStorage}>
                Reset storage
              </Button>
            </Space>
          }
        />
      );
    case 'storageUnavailable':
      return (
        <Alert
          type="info"
          showIcon
          title="Browser storage is unavailable"
          description="Changes are not saved automatically. Use Export JSON to keep your work."
        />
      );
  }
}

/** Recovery notices and the cross-tab change banner (SPEC §9.4, §9.6). */
export function PersistenceBanners() {
  const notice = useEditor((s) => s.persistence.notice);
  const externalChange = useEditor((s) => s.persistence.externalChange);
  const actions = usePersistenceActions();
  const dragging = useIsDragging();
  if (!notice && !externalChange) return null;
  return (
    <Space orientation="vertical" style={{ width: '100%', padding: '8px 16px' }}>
      {notice && <NoticeBanner notice={notice} actions={actions} />}
      {externalChange && (
        <Alert
          type="warning"
          showIcon
          title="This page was changed in another tab"
          description="Autosave is paused. Load the other tab's version, or keep yours (it will overwrite the other tab's changes)."
          action={
            <Space orientation="vertical">
              <Button size="small" disabled={dragging} onClick={actions.loadNewer}>
                Load newer version
              </Button>
              <Button size="small" disabled={dragging} onClick={actions.keepMine}>
                Keep mine
              </Button>
            </Space>
          }
        />
      )}
    </Space>
  );
}
