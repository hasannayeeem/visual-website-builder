import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDoc, sequentialIds } from '@/core/model/__fixtures__/builders';
import { updateNodeProps } from '@/core/model/operations';
import type { PageDocument } from '@/core/model/schema';
import type { InspectorProvider, Issue } from '@/core/inspector/types';
import { createEditorStore, type EditorStore } from './editorStore';
import { INSPECTOR_DEBOUNCE_MS, createInspectorController } from './inspectorController';

/**
 * SPEC §12.2 and P9-D3′/D3″: debounce, abort, the stale guard and every race between runs.
 * The fake provider never settles by itself; each test settles calls in the order it wants.
 * Vitest fails a run on any unhandled rejection, so the rejection tests also prove none escape.
 */

type Call = {
  doc: PageDocument;
  signal: AbortSignal;
  resolve(issues: Issue[]): void;
  reject(error: unknown): void;
};

function fakeProvider() {
  const calls: Call[] = [];
  const provider: InspectorProvider = {
    id: 'fake',
    analyze: (doc, { signal }) =>
      new Promise<Issue[]>((resolve, reject) => calls.push({ doc, signal, resolve, reject })),
  };
  return { provider, calls };
}

const issue = (id: string): Issue => ({
  id,
  ruleId: 'test/rule',
  category: 'design',
  severity: 'info',
  message: id,
  nodeId: null,
  source: 'fake',
});

const flush = () => vi.advanceTimersByTimeAsync(0);

function setup() {
  const store: EditorStore = createEditorStore({
    ids: sequentialIds('n'),
    clock: { now: () => Date.now() },
    assertInvariants: true,
    initialDocument: buildDoc([{ id: 's', children: [{ id: 't', type: 'text' }] }]),
  });
  const { provider, calls } = fakeProvider();
  const controller = createInspectorController({ store, provider });
  const type = (text: string) =>
    store
      .getState()
      .applyEdit((doc) => updateNodeProps(doc, 't', { text }), { coalesceKey: 't:text' });
  const call = (index: number): Call => {
    const found = calls[index];
    if (!found) throw new Error(`no call ${index} (have ${calls.length})`);
    return found;
  };
  const inspector = () => store.getState().inspector;
  const present = () => store.getState().history.present;
  return { store, controller, calls, call, type, inspector, present };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('inspectorController: scheduling', () => {
  it('runs once immediately on start, for the current document', async () => {
    const t = setup();
    t.controller.start();
    expect(t.calls).toHaveLength(1);
    expect(t.call(0).doc).toBe(t.present());
    expect(t.inspector().running).toBe(true);
    t.call(0).resolve([issue('a')]);
    await flush();
    expect(t.inspector()).toEqual({
      issues: [issue('a')],
      running: false,
      forDocument: t.present(),
      failed: false,
    });
    t.controller.dispose();
  });

  it(`runs ${INSPECTOR_DEBOUNCE_MS} ms after the last document change; a burst gives one run`, async () => {
    expect(INSPECTOR_DEBOUNCE_MS).toBe(300);
    const t = setup();
    t.controller.start();
    t.call(0).resolve([]);
    await flush();
    for (const text of ['a', 'ab', 'abc', 'abcd']) {
      t.type(text);
      // Pending counts as running, so stale results are never shown as current.
      expect(t.inspector().running).toBe(true);
      await vi.advanceTimersByTimeAsync(200);
    }
    expect(t.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(99);
    expect(t.calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(t.calls).toHaveLength(2);
    expect(t.call(1).doc).toBe(t.present());
    t.controller.dispose();
  });

  it('runNow cancels the pending debounce and runs at once', async () => {
    const t = setup();
    t.controller.start();
    t.type('x');
    t.controller.runNow();
    expect(t.calls).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1000);
    expect(t.calls).toHaveLength(2);
    t.controller.dispose();
  });

  it('undo, redo, load, import and reset each trigger exactly one run after the debounce', async () => {
    const t = setup();
    t.controller.start();
    t.type('a');
    await vi.advanceTimersByTimeAsync(INSPECTOR_DEBOUNCE_MS);
    const actions = [
      () => t.store.getState().undo(),
      () => t.store.getState().redo(),
      () => t.store.getState().loadDocument(buildDoc([{ id: 'x' }])),
      () => t.store.getState().importDocument(buildDoc([{ id: 'y' }])),
      () => t.store.getState().resetDocument(),
    ];
    for (const act of actions) {
      const before = t.calls.length;
      act();
      await vi.advanceTimersByTimeAsync(INSPECTOR_DEBOUNCE_MS - 1);
      expect(t.calls.length).toBe(before);
      await vi.advanceTimersByTimeAsync(1);
      expect(t.calls.length).toBe(before + 1);
      expect(t.calls.at(-1)?.doc).toBe(t.present());
    }
    t.controller.dispose();
  });

  it('non-document updates never schedule a run (P9-D3″), including its own results', async () => {
    const t = setup();
    t.controller.start();
    t.call(0).resolve([issue('a')]);
    await flush();
    const s = t.store.getState();
    s.select('t');
    s.select(null);
    s.setBreakpoint('mobile');
    s.setMode('preview');
    s.toggleInspector();
    s.setPersistence({ status: 'saved' });
    s.breakCoalescing();
    s.setInspectorRunning(true);
    s.setInspectorRunning(false);
    s.applyInspectorResult([issue('b')], t.present());
    s.inspectionFailed();
    await vi.advanceTimersByTimeAsync(5 * INSPECTOR_DEBOUNCE_MS);
    expect(t.calls).toHaveLength(1);
    t.controller.dispose();
  });

  it('inspection never creates history entries during a typing burst', async () => {
    const t = setup();
    t.controller.start();
    for (const text of ['a', 'ab', 'abc']) {
      t.type(text);
      await vi.advanceTimersByTimeAsync(INSPECTOR_DEBOUNCE_MS);
      t.calls.at(-1)?.resolve([issue(text)]);
      await flush();
    }
    // Three keystrokes 300 ms apart stay within the 500 ms coalescing window: one entry.
    expect(t.store.getState().history.past).toHaveLength(1);
    expect(t.store.getState().history.future).toHaveLength(0);
    expect(t.inspector().issues).toEqual([issue('abc')]);
    t.controller.dispose();
  });
});

describe('inspectorController: races (P9-D3′)', () => {
  it('an older run resolving after a newer one is ignored', async () => {
    const t = setup();
    t.controller.start();
    t.type('a');
    await vi.advanceTimersByTimeAsync(INSPECTOR_DEBOUNCE_MS);
    t.call(1).resolve([issue('new')]);
    await flush();
    t.call(0).resolve([issue('old')]);
    await flush();
    expect(t.inspector().issues).toEqual([issue('new')]);
    expect(t.inspector().forDocument).toBe(t.present());
    t.controller.dispose();
  });

  it('starting a run aborts the previous one; an aborted run that resolves is ignored', async () => {
    const t = setup();
    t.controller.start();
    t.controller.runNow();
    expect(t.call(0).signal.aborted).toBe(true);
    expect(t.call(1).signal.aborted).toBe(false);
    t.call(0).resolve([issue('aborted')]);
    await flush();
    expect(t.inspector().issues).toEqual([]);
    expect(t.inspector().running).toBe(true);
    t.controller.dispose();
  });

  it('two runs for the same document reference: only the latest applies', async () => {
    const t = setup();
    t.controller.start();
    t.controller.runNow();
    expect(t.call(0).doc).toBe(t.call(1).doc);
    // The older one settles first: ignored, and it does not end the newer run.
    t.call(0).resolve([issue('first')]);
    await flush();
    expect(t.inspector().issues).toEqual([]);
    expect(t.inspector().running).toBe(true);
    t.call(1).resolve([issue('second')]);
    await flush();
    expect(t.inspector()).toMatchObject({ issues: [issue('second')], running: false });
    t.controller.dispose();
  });

  it('an older run settling (either way) never clears the newer run’s running state', async () => {
    const t = setup();
    t.controller.start();
    t.type('a');
    await vi.advanceTimersByTimeAsync(INSPECTOR_DEBOUNCE_MS);
    t.call(0).reject(new Error('old failure'));
    await flush();
    expect(t.inspector()).toMatchObject({ running: true, failed: false });
    t.controller.dispose();
  });

  it('a run for an outdated document is not applied while a newer run is pending', async () => {
    const t = setup();
    t.controller.start();
    t.type('a'); // pending; run 0 is still the latest started run
    t.call(0).resolve([issue('outdated')]);
    await flush();
    expect(t.inspector().issues).toEqual([]);
    expect(t.inspector().running).toBe(true);
    t.controller.dispose();
  });

  // Review finding F3: a debounced run that is pending supersedes the in-flight one.
  it('an in-flight run that rejects while a debounced run is pending reports nothing', async () => {
    const t = setup();
    t.controller.start();
    t.call(0).resolve([issue('a')]);
    await flush();
    t.controller.runNow();
    t.type('x'); // a debounced run is now pending
    expect(t.call(1).signal.aborted).toBe(true);
    t.call(1).reject(new Error('provider down'));
    await flush();
    expect(t.inspector()).toMatchObject({ issues: [issue('a')], running: true, failed: false });
    // The pending run still runs and applies.
    await vi.advanceTimersByTimeAsync(INSPECTOR_DEBOUNCE_MS);
    t.call(2).resolve([issue('b')]);
    await flush();
    expect(t.inspector()).toMatchObject({ issues: [issue('b')], running: false, failed: false });
    t.controller.dispose();
  });

  it('an in-flight run for a document that came back (edit, undo) does not end a pending run', async () => {
    const t = setup();
    t.controller.start();
    t.call(0).resolve([]);
    await flush();
    t.controller.runNow(); // run 1, for document D
    t.type('x'); // D → D′: pending
    t.store.getState().undo(); // D′ → D (same reference as run 1's document): still pending
    expect(t.present()).toBe(t.call(1).doc);
    t.call(1).resolve([issue('early')]);
    await flush();
    expect(t.inspector()).toMatchObject({ issues: [], running: true });
    await vi.advanceTimersByTimeAsync(INSPECTOR_DEBOUNCE_MS);
    expect(t.calls).toHaveLength(3);
    t.call(2).resolve([issue('final')]);
    await flush();
    expect(t.inspector()).toMatchObject({ issues: [issue('final')], running: false });
    t.controller.dispose();
  });
});

describe('inspectorController: failures and disposal', () => {
  it('a rejecting provider ends the run, keeps previous issues and marks them failed', async () => {
    const t = setup();
    t.controller.start();
    t.call(0).resolve([issue('a')]);
    await flush();
    t.type('x');
    await vi.advanceTimersByTimeAsync(INSPECTOR_DEBOUNCE_MS);
    t.call(1).reject(new Error('provider down'));
    await flush();
    expect(t.inspector()).toMatchObject({ issues: [issue('a')], running: false, failed: true });
    expect(t.inspector().forDocument).not.toBe(t.present());
    t.controller.dispose();
  });

  it('a failed manual Run on the same document is reported, not shown as current', async () => {
    const t = setup();
    t.controller.start();
    t.call(0).resolve([issue('a')]);
    await flush();
    expect(t.inspector()).toMatchObject({ forDocument: t.present(), failed: false });
    t.controller.runNow();
    t.call(1).reject(new Error('provider down'));
    await flush();
    // Same document reference, but the failure is explicit.
    expect(t.inspector()).toMatchObject({
      issues: [issue('a')],
      running: false,
      forDocument: t.present(),
      failed: true,
    });
    // The next successful run clears it.
    t.controller.runNow();
    t.call(2).resolve([]);
    await flush();
    expect(t.inspector()).toMatchObject({ issues: [], failed: false });
    t.controller.dispose();
  });

  it('a provider that throws synchronously is a failure, not a crash', async () => {
    const store = createEditorStore({
      ids: sequentialIds('n'),
      clock: { now: () => 0 },
      assertInvariants: true,
      initialDocument: buildDoc([{ id: 's' }]),
    });
    const provider: InspectorProvider = {
      id: 'throws',
      analyze: () => {
        throw new Error('sync');
      },
    };
    const controller = createInspectorController({ store, provider });
    expect(() => controller.start()).not.toThrow();
    await flush();
    expect(store.getState().inspector).toMatchObject({ running: false, failed: true });
    controller.dispose();
  });

  it('an aborted latest run that rejects (AbortError) changes nothing after dispose', async () => {
    const t = setup();
    t.controller.start();
    t.controller.dispose();
    expect(t.call(0).signal.aborted).toBe(true);
    expect(t.inspector().running).toBe(false);
    const abort = new Error('aborted');
    abort.name = 'AbortError';
    t.call(0).reject(abort);
    await flush();
    expect(t.inspector()).toMatchObject({ running: false, failed: false });
  });

  it('dispose mid-run: nothing is applied, running is cleared, no later runs', async () => {
    const t = setup();
    t.controller.start();
    t.type('a');
    t.controller.dispose();
    expect(t.inspector().running).toBe(false);
    t.call(0).resolve([issue('late')]);
    await flush();
    await vi.advanceTimersByTimeAsync(5 * INSPECTOR_DEBOUNCE_MS);
    t.type('ab');
    await vi.advanceTimersByTimeAsync(5 * INSPECTOR_DEBOUNCE_MS);
    expect(t.calls).toHaveLength(1);
    expect(t.inspector()).toMatchObject({ issues: [], running: false });
    // runNow after dispose is a no-op.
    t.controller.runNow();
    expect(t.calls).toHaveLength(1);
  });
});
