import { act, fireEvent, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { updateNodeProps, updatePageSettings } from '@/core/model/operations';
import { EditorErrorBoundary } from './EditorErrorBoundary';
import { useEditorStore } from './EditorProvider';
import { renderEditor } from './testing/renderEditor';
import { useEditAction } from './useEditAction';

let currentStore: ReturnType<typeof useEditorStore> | undefined;

function Actions() {
  const store = useEditorStore();
  useEffect(() => {
    currentStore = store;
  });
  const run = useEditAction();
  return (
    <>
      <button
        type="button"
        onClick={() =>
          run(() => store.getState().applyEdit((d) => updatePageSettings(d, { title: 'Edited' })))
        }
      >
        valid edit
      </button>
      <button
        type="button"
        onClick={() => {
          const result = run(() =>
            store.getState().applyEdit((d) => updateNodeProps(d, 'ghost', { text: 'x' })),
          );
          document.body.dataset.lastResult = result?.ok === false ? result.error.code : 'none';
        }}
      >
        expected error
      </button>
      <button
        type="button"
        onClick={() =>
          run(() => {
            throw new Error('broken ID generator contract');
          })
        }
      >
        programmer error
      </button>
    </>
  );
}

/** Same structure as EditorShell: the boundary wraps the provider. */
const renderWithBoundary = (onReload = vi.fn()) =>
  renderEditor(<Actions />, {
    outer: (provider) => <EditorErrorBoundary onReload={onReload}>{provider}</EditorErrorBoundary>,
  });

beforeEach(() => {
  vi.useFakeTimers();
  // React logs caught render errors; keep test output readable.
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('EditorErrorBoundary + useEditAction (R5, P5-D4)', () => {
  it('expected Result errors are returned, never thrown, and never show the fallback', () => {
    renderWithBoundary();
    fireEvent.click(screen.getByRole('button', { name: 'expected error' }));
    expect(document.body.dataset.lastResult).toBe('NODE_NOT_FOUND');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('an unexpected exception in a handler shows the fallback with the data-loss warning', () => {
    const onReload = vi.fn();
    renderWithBoundary(onReload);
    fireEvent.click(screen.getByRole('button', { name: 'programmer error' }));
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong');
    expect(alert).toHaveTextContent('Changes made after the last autosave may be lost');
    fireEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('after a fatal error the pending autosave is never written (no recovery writes)', () => {
    const { writes } = renderWithBoundary();
    fireEvent.click(screen.getByRole('button', { name: 'valid edit' }));
    // A save is pending. (Timer counts are not used here: AntD schedules its own timers.)
    expect(currentStore?.getState().persistence.status).toBe('dirty');
    fireEvent.click(screen.getByRole('button', { name: 'programmer error' }));
    expect(screen.getByRole('alert')).toBeInTheDocument();
    act(() => {
      vi.advanceTimersByTime(10_000);
    });
    expect(writes).toEqual([]);
  });
});
