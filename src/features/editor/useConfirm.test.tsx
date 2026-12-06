import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useDialogs } from './EditorProvider';
import { renderEditor } from './testing/renderEditor';

let results: boolean[] = [];
let openDuringDialog: boolean | undefined;

function Opener() {
  const { confirm, isDialogOpen } = useDialogs();
  return (
    <button
      type="button"
      onClick={async () => {
        const promise = confirm({ title: 'Reset the page?', okText: 'Reset' });
        openDuringDialog = isDialogOpen();
        results.push(await promise);
      }}
    >
      open
    </button>
  );
}

describe('useDialogs().confirm (R4, R6)', () => {
  it('resolves true on OK and tracks the open dialog', async () => {
    results = [];
    renderEditor(<Opener />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'open' }));
    });
    expect(openDuringDialog).toBe(true);
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('Reset the page?');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Reset' }));
    });
    await waitFor(() => expect(results).toEqual([true]));
  });

  it('resolves false on Cancel', async () => {
    results = [];
    renderEditor(<Opener />);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'open' }));
    });
    await screen.findByRole('dialog');
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    });
    await waitFor(() => expect(results).toEqual([false]));
  });
});
