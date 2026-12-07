'use client';

import { ConfigProvider, type ThemeConfig } from 'antd';
import { useSyncExternalStore } from 'react';
import { EditorDndProvider } from '../dnd/EditorDndProvider';
import { EditorErrorBoundary } from './EditorErrorBoundary';
import { EditorLayout } from './EditorLayout';
import { EditorProvider } from './EditorProvider';

const subscribeNever = () => () => {};

/**
 * AntD's default error (#ff4d4f) and placeholder (rgba(0,0,0,.25)) colours fail WCAG AA
 * contrast on white (found by the axe smoke test). These tokens keep the default look
 * while meeting 4.5:1: #cf1322 ≈ 5.6:1, #767676 ≈ 4.5:1.
 */
const theme: ThemeConfig = {
  token: { colorError: '#cf1322', colorTextPlaceholder: '#767676' },
};

/**
 * The editor application. It renders only on the client (server snapshot: "Loading…"),
 * so the store, random IDs and storage are created after mount and there is no hydration
 * mismatch (SPEC §2.3). The error boundary wraps the provider (P5-D4). Drag and drop wraps
 * the layout so its controls and shortcuts can read the drag state (P6-D4).
 */
export function EditorShell() {
  const isClient = useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );
  if (!isClient) return <p style={{ padding: 24 }}>Loading…</p>;
  return (
    <ConfigProvider theme={theme}>
      <EditorErrorBoundary>
        <EditorProvider>
          <EditorDndProvider>
            <EditorLayout />
          </EditorDndProvider>
        </EditorProvider>
      </EditorErrorBoundary>
    </ConfigProvider>
  );
}
