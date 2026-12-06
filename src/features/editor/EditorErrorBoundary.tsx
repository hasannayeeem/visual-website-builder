'use client';

import { Button } from 'antd';
import { Component, type ErrorInfo, type ReactNode } from 'react';

type Props = { children: ReactNode; onReload?: () => void };
type State = { failed: boolean };

/**
 * Fallback for unexpected programmer errors (P5-D4, R5). It replaces the editor, which
 * unmounts the provider and disposes the persistence controller: a pending autosave is
 * cancelled, never written. No automatic recovery write or flush happens here.
 */
export class EditorErrorBoundary extends Component<Props, State> {
  override state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  override componentDidCatch(error: unknown, info: ErrorInfo): void {
    console.error('Unexpected editor error', error, info.componentStack);
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    const reload = this.props.onReload ?? (() => window.location.reload());
    return (
      <div role="alert" style={{ padding: 48, maxWidth: 560, margin: '0 auto' }}>
        <h2>Something went wrong.</h2>
        <p>Reload the page to continue. Changes made after the last autosave may be lost.</p>
        <Button type="primary" onClick={reload}>
          Reload
        </Button>
      </div>
    );
  }
}
