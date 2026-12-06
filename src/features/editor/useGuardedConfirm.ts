'use client';

import { App } from 'antd';
import { useCallback } from 'react';
import { useDialogs, type ConfirmOptions } from './EditorProvider';

export const CHANGED_WHILE_OPEN =
  'The page changed while the dialog was open; nothing was changed. Please try again.';

/**
 * Confirmation with a precondition snapshot (R6): the snapshot taken when the dialog opens
 * is compared again on OK. If anything relevant changed meanwhile (e.g. a storage event),
 * the action is not performed. Cancel performs nothing.
 */
export function useGuardedConfirm() {
  const { confirm } = useDialogs();
  const { message } = App.useApp();

  return useCallback(
    async <S>(
      options: ConfirmOptions,
      snapshot: () => S,
      unchanged: (before: S, now: S) => boolean,
      action: () => void,
    ): Promise<boolean> => {
      const before = snapshot();
      if (!(await confirm(options))) return false;
      if (!unchanged(before, snapshot())) {
        void message.warning(CHANGED_WHILE_OPEN);
        return false;
      }
      action();
      return true;
    },
    [confirm, message],
  );
}
