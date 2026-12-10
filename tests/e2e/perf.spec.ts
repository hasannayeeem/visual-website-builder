import { expect, test, type Page, type TestInfo } from '@playwright/test';
import {
  PERF_LEAVES_PER_SECTION,
  PERF_SECTIONS,
  perfEnvelope,
  perfLeafId,
} from '../../src/core/__fixtures__/perfDocument';
import { openEditor, seedStorage, selectTarget } from './fixtures';

/**
 * Performance harness (PRD NFR-1 – NFR-3; PLAN P10-D1 – D4). All instrumentation lives in this
 * test (`addInitScript`); production code is unchanged.
 *
 * Latency = from the triggering event's `timeStamp` (capture phase) to the first animation frame
 * in which the expected DOM change is present, followed by a MessageChannel task. That is a
 * **next-paint approximation**: the frame's rendering work is done, but it does not prove that
 * pixels reached the screen. A missing DOM change fails the test; it is never discarded.
 * Chromium's Event Timing (`PerformanceEventTiming`) is collected for comparison where the
 * runtime supports it. It only reports events of 16 ms or more, so missing entries are counted
 * and reported, never treated as zero.
 */

const THRESHOLD_MS = 50; // PRD NFR-1 and NFR-2: p95 < 50 ms. Do not change (AGENTS.md §8.7).
const LCP_THRESHOLD_MS = 2500; // PRD NFR-3.
const WARMUP = 5;
const MEASURED = 50;
const HISTORY_FILL = 110; // more than the 100-step limit (SPEC §6.1)
const LCP_LOADS = 10;

type Expectation =
  | { kind: 'text'; selector: string; value: string }
  | { kind: 'style'; selector: string; property: 'paddingTop'; value: string }
  | { kind: 'order'; first: string; second: string };

type Sample = { start: number; end: number; frames: number; eventTiming: number | null };

declare global {
  interface Window {
    __perf: {
      arm(eventType: 'input' | 'keydown', expectation: Expectation): void;
      done(): Promise<Sample>;
    };
  }
}

/** Installed before the app's scripts. Runs in the page. */
function installHarness() {
  type Pending = {
    eventType: string;
    expectation: Expectation;
    start: number | null;
    resolve: (s: Sample) => void;
    promise: Promise<Sample>;
  };
  const eventTimings: { name: string; startTime: number; duration: number }[] = [];
  const supportsEventTiming =
    typeof PerformanceObserver !== 'undefined' &&
    (PerformanceObserver.supportedEntryTypes ?? []).includes('event');
  if (supportsEventTiming) {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries())
        eventTimings.push({ name: e.name, startTime: e.startTime, duration: e.duration });
    }).observe({ type: 'event', buffered: true, durationThreshold: 16 } as PerformanceObserverInit);
  }
  let pending: Pending | null = null;

  const holds = (x: Expectation): boolean => {
    if (x.kind === 'text') return document.querySelector(x.selector)?.textContent === x.value;
    if (x.kind === 'style') {
      const el = document.querySelector<HTMLElement>(x.selector);
      return el?.style[x.property] === x.value;
    }
    const first = document.querySelector(`[data-node-id="${x.first}"]`);
    const second = document.querySelector(`[data-node-id="${x.second}"]`);
    return Boolean(
      first && second && first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING,
    );
  };

  const onEvent = (event: Event) => {
    const p = pending;
    if (!p || p.start !== null || event.type !== p.eventType) return;
    const start = event.timeStamp;
    p.start = start;
    let frames = 0;
    const channel = new MessageChannel();
    const frame = () =>
      requestAnimationFrame(() => {
        frames += 1;
        if (!holds(p.expectation)) {
          if (frames > 600) return; // ~10 s: leave the promise pending; the test times out
          frame();
          return;
        }
        channel.port1.onmessage = () => {
          const end = performance.now();
          // Event Timing is delivered asynchronously; give it a moment before matching.
          setTimeout(() => {
            const entry = eventTimings.find(
              (e) => e.name === p.eventType && Math.abs(e.startTime - start) < 1,
            );
            p.resolve({ start, end, frames, eventTiming: entry ? entry.duration : null });
          }, 50);
        };
        channel.port2.postMessage(null);
      });
    frame();
  };
  window.addEventListener('input', onEvent, true);
  window.addEventListener('keydown', onEvent, true);

  window.__perf = {
    arm(eventType, expectation) {
      if (holds(expectation)) throw new Error('expected change already present before the event');
      let resolve!: (s: Sample) => void;
      const promise = new Promise<Sample>((r) => (resolve = r));
      pending = { eventType, expectation, start: null, resolve, promise };
    },
    done() {
      if (!pending) throw new Error('not armed');
      return pending.promise.finally(() => (pending = null));
    },
  };
}

/** Nearest-rank percentile. */
const percentile = (values: number[], p: number) => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] ?? NaN;
};
const round = (n: number) => Math.round(n * 10) / 10;
const stats = (values: number[]) => ({
  n: values.length,
  p50: round(percentile(values, 50)),
  p95: round(percentile(values, 95)),
  max: round(Math.max(...values)),
});

type SeriesReport = {
  series: string;
  method: string;
  measured: ReturnType<typeof stats>;
  includingWarmup: ReturnType<typeof stats>;
  warmupMs: number[];
  measuredMs: number[];
  eventTiming: {
    supported: boolean;
    entries: number;
    missing: number;
    measured: ReturnType<typeof stats> | null;
  };
  byLabel?: Record<string, unknown>;
};

async function report(
  testInfo: TestInfo,
  series: string,
  samples: Sample[],
  supported: boolean,
  /** Optional label per sample (e.g. the edited field), for a per-label breakdown. */
  labels?: string[],
): Promise<SeriesReport> {
  const durations = samples.map((s) => s.end - s.start);
  const measuredSamples = samples.slice(WARMUP);
  const measuredMs = durations.slice(WARMUP);
  const et = measuredSamples.map((s) => s.eventTiming).filter((d): d is number => d !== null);
  const result: SeriesReport = {
    series,
    method: 'event.timeStamp → first rAF with the DOM change → MessageChannel (next-paint approx.)',
    measured: stats(measuredMs),
    includingWarmup: stats(durations),
    warmupMs: durations.slice(0, WARMUP).map(round),
    measuredMs: measuredMs.map(round),
    eventTiming: {
      supported,
      entries: et.length,
      missing: measuredSamples.length - et.length,
      measured: et.length > 0 ? stats(et) : null,
    },
  };
  if (labels) {
    const measuredLabels = labels.slice(WARMUP);
    result.byLabel = Object.fromEntries(
      [...new Set(measuredLabels)].map((label) => {
        const own = measuredSamples.filter((_, i) => measuredLabels[i] === label);
        const ownEt = own.map((x) => x.eventTiming).filter((d): d is number => d !== null);
        return [
          label,
          {
            approx: stats(own.map((x) => x.end - x.start)),
            eventTiming: {
              entries: ownEt.length,
              of: own.length,
              stats: ownEt.length ? stats(ownEt) : null,
            },
          },
        ];
      }),
    );
  }
  await testInfo.attach(`${series}.json`, {
    body: JSON.stringify(result, null, 2),
    contentType: 'application/json',
  });
  console.log(
    `[perf] ${testInfo.project.name} ${series}: ${JSON.stringify(result.measured)} ` +
      `incl. warm-up ${JSON.stringify(result.includingWarmup)}; Event Timing ` +
      (supported
        ? `${et.length}/${measuredSamples.length} entries ≥16 ms ${JSON.stringify(result.eventTiming.measured)}`
        : 'unsupported') +
      `; frames p50 ${percentile(
        measuredSamples.map((s) => s.frames),
        50,
      )}` +
      (result.byLabel ? `; by field ${JSON.stringify(result.byLabel)}` : ''),
  );
  return result;
}

async function measure(
  page: Page,
  eventType: 'input' | 'keydown',
  expectation: Expectation,
  act: () => Promise<void>,
): Promise<Sample> {
  await page.evaluate(([t, x]) => window.__perf.arm(t, x), [eventType, expectation] as const);
  await act();
  return page.evaluate(() => window.__perf.done());
}

const eventTimingSupported = (page: Page) =>
  page.evaluate(() => (PerformanceObserver.supportedEntryTypes ?? []).includes('event'));

async function openPerfDocument(page: Page) {
  await page.addInitScript(installHarness);
  await seedStorage(page, perfEnvelope());
  const canvas = await openEditor(page);
  await expect(canvas.getByTestId('canvas-node')).toHaveCount(
    PERF_SECTIONS * (PERF_LEAVES_PER_SECTION + 1),
  );
  // 200 nodes prove the fixture was loaded, not replaced by a blank or recovered document.
  return canvas;
}

// Tagged `@perf`: the gate runs these in their own single-worker stage after the functional suite
// (`npm run e2e:perf`), never in parallel with other tests. Thresholds are unchanged.
test.describe(
  'performance on the seeded 200-node document (NFR-1 – NFR-3)',
  { tag: '@perf' },
  () => {
    test('NFR-1: property-edit latency p95 < 50 ms', async ({ page }, testInfo) => {
      test.setTimeout(120_000); // a long measurement series; not a stability workaround
      const canvas = await openPerfDocument(page);
      const id = perfLeafId(1, 1);
      await selectTarget(canvas, id).click();
      const heading = `[data-node-id="${id}"] :is(h1, h2, h3, h4, h5, h6)`;
      const textField = page.getByLabel('Text', { exact: true });
      const paddingTop = page.getByLabel('Padding top', { exact: true });
      let text = (await textField.inputValue()) ?? '';
      const samples: Sample[] = [];
      const fields: string[] = [];
      // Alternating two fields: the field change ends each coalescing burst (SPEC §6.2), so every
      // sample is an independent recorded edit.
      for (let i = 0; i < WARMUP + MEASURED; i += 1) {
        if (i % 2 === 0) {
          await textField.focus();
          await textField.press('End');
          const char = String.fromCharCode(97 + ((i / 2) % 26));
          text += char;
          fields.push('text');
          samples.push(
            await measure(page, 'input', { kind: 'text', selector: heading, value: text }, () =>
              page.keyboard.press(char),
            ),
          );
        } else {
          const digit = String((((i - 1) / 2) % 9) + 1);
          await paddingTop.focus();
          await page.keyboard.press('ControlOrMeta+a');
          fields.push('paddingTop');
          samples.push(
            await measure(
              page,
              'input',
              { kind: 'style', selector: heading, property: 'paddingTop', value: `${digit}px` },
              () => page.keyboard.press(digit),
            ),
          );
        }
      }
      const result = await report(
        testInfo,
        'nfr1-property-edit',
        samples,
        await eventTimingSupported(page),
        fields,
      );
      expect(result.measured.n).toBe(MEASURED);
      expect(result.measured.p95).toBeLessThan(THRESHOLD_MS);
    });

    test('NFR-2: undo/redo latency p95 < 50 ms with a full 100-entry history', async ({
      page,
    }, testInfo) => {
      test.setTimeout(180_000); // a long measurement series; not a stability workaround
      const canvas = await openPerfDocument(page);
      const a = perfLeafId(1, 1); // Heading
      const b = perfLeafId(1, 2); // Text
      await selectTarget(canvas, a).click();
      // The properties panel's move buttons (the canvas node toolbar has the same names).
      const moves = page.getByRole('group', { name: 'Move Heading', exact: true });
      const down = moves.getByRole('button', { name: 'Move Heading down', exact: true });
      const up = moves.getByRole('button', { name: 'Move Heading up', exact: true });
      // Fill: 110 recorded moves (down, up, …), more than the 100-step limit. Even count: the
      // order is back to a, b; the node count stays 200.
      for (let i = 0; i < HISTORY_FILL; i += 1) await (i % 2 === 0 ? down : up).click();
      const aFirst: Expectation = { kind: 'order', first: a, second: b };
      const bFirst: Expectation = { kind: 'order', first: b, second: a };
      await expect
        .poll(() => page.evaluate(() => document.activeElement?.tagName))
        .not.toBe('INPUT');

      // Undo k (1-based) restores the state after move 110 - k: odd k → b first, even k → a first.
      const undos: Sample[] = [];
      for (let k = 1; k <= WARMUP + MEASURED; k += 1)
        undos.push(
          await measure(page, 'keydown', k % 2 === 1 ? bFirst : aFirst, () =>
            page.keyboard.press('ControlOrMeta+z'),
          ),
        );
      // 55 undos ended on "b first"; each redo toggles back.
      const redos: Sample[] = [];
      for (let k = 1; k <= WARMUP + MEASURED; k += 1)
        redos.push(
          await measure(page, 'keydown', k % 2 === 1 ? aFirst : bFirst, () =>
            page.keyboard.press('ControlOrMeta+Shift+z'),
          ),
        );

      // Depth check AFTER the measured series (P10-D2): the redos restored the full history, so
      // exactly 100 undos are possible, then Undo is disabled.
      const undoButton = page.getByTestId('toolbar-undo');
      for (let k = 1; k <= 100; k += 1) {
        await page.keyboard.press('ControlOrMeta+z');
        if (k === 99) await expect(undoButton).toBeEnabled();
      }
      await expect(undoButton).toBeDisabled();
      // 100 undos from the state after move 110 = the state after move 10: a first.
      await expect
        .poll(() =>
          page.evaluate(
            ([x, y]) => {
              const first = document.querySelector(`[data-node-id="${x}"]`);
              const second = document.querySelector(`[data-node-id="${y}"]`);
              return Boolean(first && second && first.compareDocumentPosition(second) & 4);
            },
            [a, b] as const,
          ),
        )
        .toBe(true);

      const supported = await eventTimingSupported(page);
      const undo = await report(testInfo, 'nfr2-undo', undos, supported);
      const redo = await report(testInfo, 'nfr2-redo', redos, supported);
      expect(undo.measured.n).toBe(MEASURED);
      expect(redo.measured.n).toBe(MEASURED);
      expect(undo.measured.p95).toBeLessThan(THRESHOLD_MS);
      expect(redo.measured.p95).toBeLessThan(THRESHOLD_MS);
    });

    for (const scenario of ['empty storage', '200-node document'] as const) {
      test(`NFR-3: initial-load LCP < 2.5 s, ${scenario} (${LCP_LOADS} cold loads)`, async ({
        browser,
      }, testInfo) => {
        test.setTimeout(180_000); // ten cold browser contexts; not a stability workaround
        const lcp: number[] = [];
        const fcp: number[] = [];
        const loadEnd: number[] = [];
        let supported: boolean | null = null;
        for (let i = 0; i < LCP_LOADS; i += 1) {
          const context = await browser.newContext({
            viewport: { width: 1920, height: 1080 },
            baseURL: testInfo.project.use.baseURL,
          });
          const page = await context.newPage();
          await page.addInitScript(() => {
            const w = window as unknown as { __lcp: number[]; __lcpSupported: boolean };
            w.__lcp = [];
            w.__lcpSupported = (PerformanceObserver.supportedEntryTypes ?? []).includes(
              'largest-contentful-paint',
            );
            if (w.__lcpSupported)
              new PerformanceObserver((list) => {
                for (const e of list.getEntries()) w.__lcp.push(e.startTime);
              }).observe({ type: 'largest-contentful-paint', buffered: true });
          });
          if (scenario === '200-node document') await seedStorage(page, perfEnvelope());
          await page.goto('/');
          await expect(page.getByRole('region', { name: 'Canvas' })).toBeVisible();
          if (scenario === '200-node document')
            await expect(page.getByTestId('canvas-node')).toHaveCount(200);
          await page.waitForLoadState('load');
          const support = await page.evaluate(
            () => (window as unknown as { __lcpSupported: boolean }).__lcpSupported,
          );
          supported = support;
          if (support) {
            await expect
              .poll(() =>
                page.evaluate(() => (window as unknown as { __lcp: number[] }).__lcp.length),
              )
              .toBeGreaterThan(0);
            // A key press ends LCP candidate reporting, so the last entry is final.
            await page.keyboard.press('Shift');
            lcp.push(
              await page.evaluate(() => {
                const all = (window as unknown as { __lcp: number[] }).__lcp;
                return all[all.length - 1] ?? NaN;
              }),
            );
          }
          const timing = await page.evaluate(() => ({
            fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? null,
            loadEnd:
              (
                performance.getEntriesByType('navigation')[0] as
                  PerformanceNavigationTiming | undefined
              )?.loadEventEnd ?? null,
          }));
          if (timing.fcp !== null) fcp.push(timing.fcp);
          if (timing.loadEnd !== null) loadEnd.push(timing.loadEnd);
          await context.close();
        }
        const result = {
          scenario,
          lcpSupported: supported,
          lcp: lcp.length
            ? { ...stats(lcp), p75: round(percentile(lcp, 75)), samples: lcp.map(round) }
            : null,
          fcp: fcp.length ? { ...stats(fcp), samples: fcp.map(round) } : null,
          loadEventEnd: loadEnd.length ? { ...stats(loadEnd), samples: loadEnd.map(round) } : null,
        };
        await testInfo.attach(`nfr3-lcp-${scenario.replace(/\W+/g, '-')}.json`, {
          body: JSON.stringify(result, null, 2),
          contentType: 'application/json',
        });
        console.log(`[perf] ${testInfo.project.name} NFR-3 ${scenario}: ${JSON.stringify(result)}`);
        if (!supported) {
          // P10-D4: unsupported is recorded as NFR-3 *unverified* for this browser, never passed.
          testInfo.annotations.push({
            type: 'NFR-3 unverified',
            description: `${testInfo.project.name}: largest-contentful-paint is not supported`,
          });
          expect(lcp).toEqual([]);
          expect(fcp.length + loadEnd.length).toBeGreaterThan(0); // informative timings exist
          return;
        }
        expect(lcp).toHaveLength(LCP_LOADS);
        expect(Math.max(...lcp)).toBeLessThan(LCP_THRESHOLD_MS); // every sample (strict maximum)
      });
    }
  },
);
