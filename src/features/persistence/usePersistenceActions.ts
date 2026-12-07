'use client';

import { App } from 'antd';
import { useEffect, useMemo, useRef } from 'react';
import { serializeHtml } from '@/core/export/serializeHtml';
import { exportFileName } from '@/core/persistence/envelope';
import type { PersistenceError } from '@/core/persistence/errors';
import { IMPORT_MAX_BYTES, loadDocumentFromText } from '@/core/persistence/pipeline';
import { STORAGE_KEY } from '@/core/persistence/storage';
import { downloadTextFile } from '@/platform/download';
import { readTextFile } from '@/platform/readTextFile';
import {
  useController,
  useEditorClock,
  useEditorStore,
  useFocusRequest,
} from '../editor/EditorProvider';
import { useEditAction } from '../editor/useEditAction';
import { useGuardedConfirm } from '../editor/useGuardedConfirm';

/** Plain-text description of an expected persistence error, including its first detail. */
export function describeError(error: PersistenceError): string {
  if ('issues' in error && error.issues[0]) {
    return `${error.message} (${error.issues[0].path}: ${error.issues[0].message})`;
  }
  if ('violations' in error && error.violations[0]) {
    return `${error.message} (${error.violations[0].message})`;
  }
  return error.message;
}

/**
 * Persistence UI actions (SPEC §9.4–§9.7). Every state change goes through the P4
 * controller; every destructive action is confirmed and re-checks its precondition
 * snapshot on OK (R6). Expected errors are shown as messages, never thrown (R5).
 */
export function usePersistenceActions() {
  const store = useEditorStore();
  const controller = useController();
  const clock = useEditorClock();
  const focus = useFocusRequest();
  const run = useEditAction();
  const guardedConfirm = useGuardedConfirm();
  const { message } = App.useApp();

  // Always act on the controller of the current effect run, never a disposed one (R1).
  const current = useRef(controller);
  useEffect(() => {
    current.current = controller;
  });

  return useMemo(() => {
    const persistence = () => store.getState().persistence;
    const noticeSnapshot = () => ({ notice: persistence().notice, controller: current.current });
    const sameNotice = (
      a: ReturnType<typeof noticeSnapshot>,
      b: ReturnType<typeof noticeSnapshot>,
    ) => a.notice === b.notice && a.controller === b.controller;

    const consent = (title: string, content: string, okText: string, act: () => void) =>
      void guardedConfirm(
        { title, content, okText, danger: true },
        noticeSnapshot,
        sameNotice,
        () => run(act),
      );

    const reportFailure = (
      result: { ok: true } | { ok: false; error: PersistenceError } | undefined,
    ) => {
      if (result && !result.ok) void message.error(describeError(result.error));
    };

    return {
      downloadStored: (key: string = STORAGE_KEY) => {
        const active = current.current;
        if (!active) return;
        const read = active.readStoredText(key);
        if (!read.ok) {
          void message.error(describeError(read.error));
          return;
        }
        const name = exportFileName('aiwb-stored-data', clock.now()).replace(/\.json$/, '.txt');
        downloadTextFile(name, read.value, 'text/plain');
      },

      dismissNotice: () => current.current?.dismissNotice(),

      discardStoredData: () =>
        consent(
          'Discard the stored page and start fresh?',
          'The page saved by a newer version of the editor will be deleted from this browser. Download it first if you may need it.',
          'Discard and start fresh',
          () => reportFailure(current.current?.discardStoredData()),
        ),

      resetStorage: () =>
        consent(
          'Delete the stored page?',
          'The saved page could not be loaded or backed up. Deleting it lets autosave work again. Download it first if you may need it.',
          'Delete stored data',
          () => reportFailure(current.current?.resetStorage()),
        ),

      listBackups: (): string[] => {
        const listed = current.current?.listBackups();
        return listed?.ok ? listed.value : [];
      },

      removeBackup: (key: string, onRemoved: () => void) =>
        void guardedConfirm(
          { title: 'Delete this backup?', content: key, okText: 'Delete', danger: true },
          () => ({
            controller: current.current,
            exists: current.current?.readStoredText(key).ok ?? false,
          }),
          (a, b) => a.controller === b.controller && a.exists && b.exists,
          () =>
            run(() => {
              const result = current.current?.removeBackup(key);
              reportFailure(result);
              if (result?.ok) onRemoved();
            }),
        ),

      loadNewer: () =>
        void guardedConfirm(
          {
            title: 'Load the version from the other tab?',
            content: 'Your current page and its undo history will be replaced.',
            okText: 'Replace my page',
            danger: true,
          },
          () => ({ externalChange: persistence().externalChange, controller: current.current }),
          (a, b) => b.externalChange && a.controller === b.controller,
          () =>
            run(() => {
              const result = current.current?.loadNewer();
              reportFailure(result);
              if (result?.ok) focus.request();
            }),
        ),

      keepMine: () => {
        current.current?.keepMine();
        void message.info('Your version will be saved and will replace the other tab’s changes.');
      },

      exportJson: () => {
        const active = current.current;
        if (!active) return;
        const { fileName, text } = active.exportJson();
        downloadTextFile(fileName, text, 'application/json');
      },

      /** Standalone HTML (FR-20, P8-D8): reads the current page; no history entry, no autosave. */
      exportHtml: () => {
        const document = store.getState().history.present;
        downloadTextFile(
          exportFileName(document.page.title, clock.now(), 'html'),
          serializeHtml(document),
          'text/html;charset=utf-8',
        );
      },

      /** SPEC §9.7 order (P5-D2): read → validate → confirm → import. */
      importFile: async (file: File) => {
        const read = await readTextFile(file);
        if (!read.ok) {
          void message.error(describeError(read.error));
          return;
        }
        const check = loadDocumentFromText(read.value, { maxBytes: IMPORT_MAX_BYTES });
        if (!check.ok) {
          void message.error(`Import failed: ${describeError(check.error)}`);
          return;
        }
        const snapshot = () => {
          const state = store.getState();
          return {
            present: state.history.present,
            notice: state.persistence.notice,
            externalChange: state.persistence.externalChange,
            controller: current.current,
          };
        };
        await guardedConfirm(
          {
            title: 'Import this page?',
            content: 'This replaces the current page and clears undo history. It cannot be undone.',
            okText: 'Import',
            danger: true,
          },
          snapshot,
          (a, b) =>
            a.present === b.present &&
            a.notice === b.notice &&
            a.externalChange === b.externalChange &&
            a.controller === b.controller,
          () =>
            run(() => {
              const result = current.current?.importText(read.value);
              reportFailure(result);
              if (result?.ok) focus.request();
            }),
        );
      },
    };
  }, [store, clock, focus, run, guardedConfirm, message]);
}
