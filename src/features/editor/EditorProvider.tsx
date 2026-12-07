'use client';

import { App } from 'antd';
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useStore } from 'zustand';
import type { Clock, IdGenerator } from '@/core/ids';
import { createEmptyDocument } from '@/core/model/factory';
import { STORAGE_KEY, type StorageAdapter } from '@/core/persistence/storage';
import { createLocalStorageAdapter } from '@/platform/localStorageAdapter';
import { systemClock } from '@/platform/clock';
import { createRandomIdGenerator } from '@/platform/ids';
import { subscribeToStorageKey } from '@/platform/storageEvents';
import { createEditorStore, type EditorState, type EditorStore } from '@/state/editorStore';
import {
  createPersistenceController,
  type PersistenceController,
} from '@/state/persistenceController';

export type ConfirmOptions = {
  title: string;
  content?: ReactNode;
  okText: string;
  danger?: boolean;
};

export type Dialogs = {
  /** Resolves true on OK, false on Cancel/Esc/close. */
  confirm(options: ConfirmOptions): Promise<boolean>;
  /** True while any confirmation dialog (or other modal) is open (R4). */
  isDialogOpen(): boolean;
};

type Environment = {
  store: EditorStore;
  storage: StorageAdapter;
  ids: IdGenerator;
  clock: Clock;
};

/** Where a focus request lands: the node's select target, or its drag handle (P6-D6). */
export type FocusTarget = 'select' | 'handle';

/** One-shot request to move focus to the selected node after a structural action (R2). */
export type FocusRequest = { request(target?: FocusTarget): void; consume(): FocusTarget | null };

type EditorContextValue = {
  environment: Environment;
  /** The controller of the current effect run; null before start and after dispose (R1). */
  controller: PersistenceController | null;
  dialogs: Dialogs;
  focus: FocusRequest;
};

const EditorContext = createContext<EditorContextValue | null>(null);

export type EditorProviderProps = {
  children: ReactNode;
  /** Injected dependencies (P3-D4); production defaults are used when omitted. */
  storage?: StorageAdapter;
  ids?: IdGenerator;
  clock?: Clock;
  assertInvariants?: boolean;
};

export function EditorProvider(props: EditorProviderProps) {
  return (
    <App component={false}>
      <EditorProviderInner {...props} />
    </App>
  );
}

function EditorProviderInner({
  children,
  storage,
  ids,
  clock,
  assertInvariants,
}: EditorProviderProps) {
  // Created once per provider instance (client-only: EditorShell renders after mount).
  // StrictMode may call this twice and discard one result; creating a store has no side effects.
  const [environment] = useState<Environment>(() => {
    const environmentIds = ids ?? createRandomIdGenerator();
    const environmentClock = clock ?? systemClock;
    return {
      ids: environmentIds,
      clock: environmentClock,
      storage: storage ?? createLocalStorageAdapter(),
      store: createEditorStore({
        ids: environmentIds,
        clock: environmentClock,
        assertInvariants: assertInvariants ?? process.env.NODE_ENV !== 'production',
        initialDocument: createEmptyDocument(environmentIds),
      }),
    };
  });
  const [controller, setController] = useState<PersistenceController | null>(null);

  // Persistence lifecycle (R1): one controller per effect run, fully disposed on cleanup,
  // so a StrictMode remount never reuses a disposed controller or duplicates listeners.
  useEffect(() => {
    const active = createPersistenceController({
      store: environment.store,
      storage: environment.storage,
      ids: environment.ids,
      clock: environment.clock,
    });
    active.start();
    const unsubscribeStorage = subscribeToStorageKey(STORAGE_KEY, () =>
      active.handleExternalChange(),
    );
    const onPageHide = () => active.flush();
    window.addEventListener('pagehide', onPageHide);
    // The controller is an external resource created by this effect (R1); publishing it
    // once per effect run is the intended synchronisation, not a derived-state cascade.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setController(active);
    return () => {
      window.removeEventListener('pagehide', onPageHide);
      unsubscribeStorage();
      active.dispose(); // cancels a pending autosave without writing
      setController(null);
    };
  }, [environment]);

  const { modal } = App.useApp();
  const openDialogs = useRef(0);
  const dialogs = useMemo<Dialogs>(
    () => ({
      confirm: (options) =>
        new Promise<boolean>((resolve) => {
          openDialogs.current += 1;
          let settled = false;
          const settle = (confirmed: boolean) => {
            if (settled) return;
            settled = true;
            openDialogs.current -= 1;
            resolve(confirmed);
          };
          modal.confirm({
            title: options.title,
            content: options.content,
            okText: options.okText,
            cancelText: 'Cancel',
            okButtonProps: { danger: options.danger },
            onOk: () => settle(true),
            onCancel: () => settle(false),
            afterClose: () => settle(false),
          });
        }),
      isDialogOpen: () =>
        openDialogs.current > 0 ||
        document.querySelector('[role="dialog"][aria-modal="true"]') !== null,
    }),
    [modal],
  );

  const pendingFocus = useRef<FocusTarget | null>(null);
  const focus = useMemo<FocusRequest>(
    () => ({
      request: (target = 'select') => {
        pendingFocus.current = target;
      },
      consume: () => {
        const requested = pendingFocus.current;
        pendingFocus.current = null;
        return requested;
      },
    }),
    [],
  );

  const value = useMemo(
    () => ({ environment, controller, dialogs, focus }),
    [environment, controller, dialogs, focus],
  );
  return <EditorContext.Provider value={value}>{children}</EditorContext.Provider>;
}

function useEditorContext(): EditorContextValue {
  const context = useContext(EditorContext);
  if (!context) throw new Error('Editor hooks must be used inside <EditorProvider>');
  return context;
}

export const useEditorStore = (): EditorStore => useEditorContext().environment.store;

export const useController = (): PersistenceController | null => useEditorContext().controller;

export const useDialogs = (): Dialogs => useEditorContext().dialogs;

export const useFocusRequest = (): FocusRequest => useEditorContext().focus;

/** The injected clock (deterministic in tests). */
export const useEditorClock = (): Clock => useEditorContext().environment.clock;

/** Subscribes to a slice of editor state (zustand React binding). */
export function useEditor<T>(selector: (state: EditorState) => T): T {
  return useStore(useEditorStore(), selector);
}
