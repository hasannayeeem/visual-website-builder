import { render } from '@testing-library/react';
import { StrictMode, type ReactNode } from 'react';
import { sequentialIds } from '@/core/model/__fixtures__/builders';
import {
  createMemoryStorage,
  type MemoryStorage,
  type StorageAdapter,
} from '@/core/persistence/storage';
import { EditorProvider } from '../EditorProvider';

/** Test harness: an EditorProvider with memory storage, sequential IDs and Date.now (fake timers). */
export function renderEditor(
  ui: ReactNode,
  options: {
    initial?: Record<string, string>;
    strict?: boolean;
    /** Wraps the provider, e.g. in the error boundary as EditorShell does. */
    outer?: (provider: ReactNode) => ReactNode;
    /** Adjusts the memory storage before startup, e.g. to inject failures. */
    configure?: (storage: MemoryStorage) => void;
  } = {},
) {
  const storage: MemoryStorage = createMemoryStorage(options.initial ?? {});
  options.configure?.(storage);
  const writes: string[] = [];
  const adapter: StorageAdapter = {
    ...storage,
    write: (key, value) => {
      writes.push(key);
      return storage.write(key, value);
    },
  };
  const provider = (
    <EditorProvider
      storage={adapter}
      ids={sequentialIds('n')}
      clock={{ now: () => Date.now() }}
      assertInvariants
    >
      {ui}
    </EditorProvider>
  );
  const tree = options.outer ? options.outer(provider) : provider;
  const result = render(options.strict === false ? tree : <StrictMode>{tree}</StrictMode>);
  return { ...result, storage, writes };
}
