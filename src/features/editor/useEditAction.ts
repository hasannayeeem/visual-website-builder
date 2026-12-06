'use client';

import { useCallback, useState } from 'react';

/**
 * Runs a user action and routes *unexpected* exceptions to the nearest error boundary
 * (P5-D4). Error boundaries don't see errors thrown in event handlers, so the error is
 * stored and rethrown during the next render. Expected failures are returned as Result
 * values by the store and controller and pass through untouched (R5).
 */
export function useEditAction(): <T>(action: () => T) => T | undefined {
  const [failure, setFailure] = useState<{ error: unknown } | null>(null);
  if (failure) throw failure.error;

  return useCallback(<T>(action: () => T): T | undefined => {
    try {
      return action();
    } catch (error) {
      setFailure({ error });
      return undefined;
    }
  }, []);
}
