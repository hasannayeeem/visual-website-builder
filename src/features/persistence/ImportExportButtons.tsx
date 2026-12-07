'use client';

import { DownloadOutlined, DownOutlined, UploadOutlined } from '@ant-design/icons';
import { Button, Dropdown, type MenuProps } from 'antd';
import { useRef } from 'react';
import { useIsDragging } from '../dnd/DragStateContext';
import { useController } from '../editor/EditorProvider';
import { usePersistenceActions } from './usePersistenceActions';

/**
 * JSON import and export (FR-17, FR-18) and standalone HTML export (FR-20). Both exports share one
 * "Export" menu so the header keeps its approved single-row layout (P7; human decision in P8).
 * Exporting only reads the page, so it stays available during a drag.
 */
export function ImportExportButtons() {
  const actions = usePersistenceActions();
  const ready = useController() !== null;
  const dragging = useIsDragging(); // P6-D4: import replaces the document
  const input = useRef<HTMLInputElement>(null);
  const exportItems: MenuProps['items'] = [
    { key: 'json', label: 'Export JSON', disabled: !ready },
    { key: 'html', label: 'Export HTML' },
  ];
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
          if (file && !dragging) void actions.importFile(file);
        }}
      />
      <Button
        icon={<UploadOutlined aria-hidden />}
        disabled={!ready || dragging}
        onClick={() => input.current?.click()}
      >
        Import JSON
      </Button>
      <Dropdown
        trigger={['click']}
        menu={{
          items: exportItems,
          onClick: ({ key }) => (key === 'json' ? actions.exportJson() : actions.exportHtml()),
        }}
      >
        <Button icon={<DownloadOutlined aria-hidden />} aria-haspopup="menu">
          Export <DownOutlined aria-hidden />
        </Button>
      </Dropdown>
    </>
  );
}
