'use client';

import { DownloadOutlined, UploadOutlined } from '@ant-design/icons';
import { Button } from 'antd';
import { useRef } from 'react';
import { useController } from '../editor/EditorProvider';
import { usePersistenceActions } from './usePersistenceActions';

/** JSON import and export (FR-17, FR-18). */
export function ImportExportButtons() {
  const actions = usePersistenceActions();
  const ready = useController() !== null;
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={input}
        type="file"
        accept="application/json,.json"
        aria-label="Import JSON file"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = ''; // allow choosing the same file again
          if (file) void actions.importFile(file);
        }}
      />
      <Button
        icon={<UploadOutlined aria-hidden />}
        disabled={!ready}
        onClick={() => input.current?.click()}
      >
        Import JSON
      </Button>
      <Button
        icon={<DownloadOutlined aria-hidden />}
        disabled={!ready}
        onClick={actions.exportJson}
      >
        Export JSON
      </Button>
    </>
  );
}
