# Performance engineering case study

How the editor's interaction latency was measured, why property edits were slower than they needed to be, how that was fixed, and what is still open. All numbers come from recorded runs (December 2026). Full run logs and decisions are in [PLAN.md (P10)](../PLAN.md#p10--hardening-e2e-accessibility-performance-cross-browser).

> **Summary.** Every property edit re-rendered all 19 field editors in the Properties panel. Narrowing the panel's and each field's store subscriptions cut the median **event-handler time** per keystroke from **13.6 ms to 4.3 ms** (about 68% less). Edit latency is still **not verified in Chromium**: its Event Timing for text edits is **64 ms** at p95, against an unchanged 50 ms target. The cause of that remaining delay is unknown, and it is recorded as an accepted limitation. Phase 11 repeated the benchmark in Linux CI and against the production deployment (§7). Chromium still misses the target by Event Timing in both. The deployed run added two more misses: WebKit undo by the approximation and Firefox edits by Event Timing.

## 1. Objectives and method

| Target (PRD) | Threshold | Benchmark |
|---|---|---|
| NFR-1: property-edit latency | p95 < 50 ms | 200-node document; 5 warm-up and 50 measured edits, alternating the Text and Padding top fields |
| NFR-2: undo/redo latency | p95 < 50 ms | Same document; 110 recorded moves to fill history, then 5 + 50 undos and 5 + 50 redos; 100-entry history depth verified afterwards |
| NFR-3: initial load (LCP) | < 2.5 s, every sample | 10 cold loads each with empty storage and with the 200-node document |

- **Fixture:** 20 Sections × 9 leaves (Heading, Text, Button, Image), 200 nodes. A unit test checks it passes the app's real load pipeline unchanged.
- **Environment:** production build served locally; Playwright 1.57.0 with pinned browser builds (Chromium 143, Firefox 144, WebKit); macOS 13, 8 cores, 8 GB RAM.
- **Instrumentation** lives only in the test (`addInitScript`); production code is not instrumented.

### Two latency measures, and what they mean
| Measure | From → to | Notes |
|---|---|---|
| **Next-paint approximation** (asserted) | event `timeStamp` → first animation frame with the expected DOM change → a MessageChannel task | Ends after the frame's rendering work; does **not** prove pixels reached the screen. Available in all three browsers. |
| **Event Timing `duration`** (reported) | event start → next paint, including presentation | Chromium and Firefox only; entries under 16 ms are not reported. Splits into *input delay + handler processing + presentation delay*. |

A target counts as met only when **both** measures are below it wherever Event Timing is supported. **Handler processing time is one part of the total interaction latency, not the latency itself.** The 13.6 → 4.3 ms result below is handler time.

## 2. Finding: one keystroke re-rendered the whole panel

Event Timing's breakdown in Chromium showed about **14 ms of synchronous handler work per keystroke**, both on the 200-node page and on a 2-node page. The cost came from each edit, not from the document's size. A trace of React commits, using React's own "performed work" flag, showed the cause: every edit re-rendered **all 19 field editors** of a selected Heading, with their Ant Design inputs, selects and number fields.

**Root cause: whole-document subscriptions.**
- `PropertiesPanel` selected the whole node object, which is new after every edit.
- Every field's `useFieldEditor` subscribed to the whole document (`history.present`).

```mermaid
flowchart LR
  subgraph Before
    S1[(Editor store)] -- "whole node" --> P1[PropertiesPanel]
    S1 -- "whole document" --> F1[19 field editors]
    P1 --> F1
  end
  subgraph After
    S2[(Editor store)] -- "node id + type" --> P2[PropertiesPanel]
    S2 -- "own value, deep-equal" --> F2[Field editor whose value changed]
    S2 -. "whole document, only while an invalid draft exists" .-> F2
  end
```

## 3. Fix: granular subscriptions with structural comparison

- **The panel** subscribes to the selected node's id and type only, so a property edit no longer re-renders it.
- **Each field** subscribes to its own value at its property path. Validation rebuilds a node's props on every edit, so unchanged nested values (a length, a spacing object) are new objects each time. The field therefore compares values structurally (`deepEqual`) and keeps the previous snapshot when nothing changed.
- **Invalid drafts behave exactly as before.** A field holding an invalid entry subscribes to the whole document while that draft exists, so any document change (edit, undo, redo, import, reset) still discards it. The existing draft tests pass unchanged.
- **Spacing inputs** (`LengthInput`) are memoised, so editing one side re-renders only that side.
- No new dependency and no lint suppressions. The cache lives in a per-field snapshot function for `useSyncExternalStore`.

### Regression protection (test first)
- A render-scope test counts field-editor renders per property key: a text edit re-renders only `text`, a padding edit only that side and its spacing group, and an edit to another node re-renders none. It failed **4/4** before the fix and passes after it.
- **4 deliberate mutations, all detected:**

| Mutation | Tests failed |
|---|---|
| Field always subscribes to the whole document | 4 |
| No structural comparison of the field value | 3 |
| Panel selects the whole node again | 3 |
| `LengthInput` not memoised | 1 |

An earlier render-scope fix in the same phase applies the same idea to the canvas. Memoised node frames and a drag provider that reads the document only during a drag mean an edit re-renders only the edited node's frame. It has its own render-count regression test.

## 4. Results

**Handler processing, before and after** (Chromium, 200-node document, continuous typing in the Text field; diagnostic harness; statistics over the Event Timing entries the browser reports, i.e. ≥ 16 ms: 35 of 35 before, 25 of 35 after)

| Metric | Before | After | Change |
|---|---|---|---|
| Handler processing, median | 13.6 ms | **4.3 ms** | about −68% |
| Handler processing, p95 | 17.4 ms | 5.8 ms | about −67% |
| Event Timing duration, median (handler + presentation) | 24 ms | 16 ms | −8 ms |
| Field editors re-rendered per Text edit | 19 | **1** | |

**Padding edits, Event Timing** (Chromium, `perf.spec.ts`, 25 padding edits per run):
- **Before:** 8/25 and 25/25 entries at 16 ms or more (p95 72 and 48 ms).
- **After:** **0/25 in 3 of 4 runs**, so every padding edit was below 16 ms. In the fourth run, a standalone rerun on a heavily swapping machine, 21/25 were (p95 56 ms).

**Cross-browser benchmark** (final verification, isolated performance stage; p95 in ms; 50 measured samples)

| Browser | Edit: approx / Event Timing | Undo / redo: approx | Undo / redo: Event Timing | LCP max: empty / 200 nodes |
|---|---|---|---|---|
| Chromium | 40.0 / **64** ❌ | 14.9 / 27.8 | 32 / 32 | 280 / 392 |
| Firefox | 11 / < 16 | 21 / 25 | 16 / 24 | 326 / 529 |
| WebKit | 38 / unsupported | 46 / 46 (44 / 44 on confirmation) | unsupported | LCP unsupported |

## 5. Verification strategy

Latency assertions measure the app, so they must not compete with other tests for the CPU. In an earlier gate that ran everything in parallel on 2 workers, p95 reached 50–87 ms while runs of the perf tests alone passed. Verification now runs in two mandatory stages:

```
npm run verify:  format:check → lint → typecheck → test:coverage → build
                 → e2e:functional   (every E2E test except @perf, parallel workers)
                 → e2e:perf         (@perf tests, one worker, after the functional stage)
```

Thresholds and assertions are unchanged, and every test belongs to exactly one stage.

**Final verification (2026-12-11), one run, exit 0:**

| Check | Result |
|---|---|
| Unit and component tests | **1,437 passed** |
| E2E, Chromium + Firefox + WebKit | **354 passed** (342 functional + 12 performance) |
| Coverage | **98.57% lines**, **91.65% branches** (thresholds enforced) |
| Format, lint, typecheck | clean |

## 6. Limitations

- **Chromium edit latency is not verified.** Text edits read **64 ms** p95 by Event Timing against the **unchanged 50 ms target**, while the approximation reads 40 ms. This is an accepted known limitation, not a pass.
- **The remaining delay's root cause is unknown.** Handlers take about 3–5 ms, and no long animation frame (≥ 50 ms) overlaps the slow edits, so the time is spent after the main thread (compositor, raster or presentation). It appears only when text edits alternate with layout-changing padding edits. GPU/raster tracing is deferred.
- **WebKit** supports neither Event Timing nor LCP. Its latency is checked by the approximation only, and its initial-load target is unverified. Its undo/redo margin is thin (44–46 ms).
- **Environments differ, and so do the numbers.** §1–§5 come from older pinned browser builds on one 8 GB development machine that was using a lot of swap. Run-to-run variance is large (Chromium edit approximation: 22–48 ms for the same code). §7 adds Linux CI with newer browsers, and the production deployment measured from the same development machine. Each figure is a single run.
- **Event Timing p95 is computed over the reported entries only** (those of 16 ms or more), the convention since P10. When only a few inputs are slow, this is a worst-case reading of those few. Over all 50 inputs, counting unreported ones as under 16 ms, the nearest-rank p95 is the 48th value. With 2 or fewer entries it is **under 16 ms** (Chromium undo and redo in the P11 local run, undo on the deployment). With 7 entries it falls among them, at 48 ms or more (Chromium undo in CI; Firefox edits on the deployment, 16 ms or more). The status keeps the conservative reading until the human decides otherwise.
- **All misses in §7 are accepted limitations for delivery (human, 2026-12-11; PLAN P11-D7 and P11-D8), not passes.** The conservative p95 reading, the both-measures rule and the thresholds are unchanged.
- **WebKit undo/redo has the thinnest margin.** The deployed run measured undo p95 at **55 ms** by the approximation, so the test failed (zero retries). The same build passed in CI (24 ms), and the local P10 runs read 44–46 ms.

## 7. Phase 11: CI and deployed measurements

The same `perf.spec.ts` run in two more environments: one worker, zero retries, unchanged thresholds, single runs. The latency figures measure the browser and the client machine. The deployment mainly changes initial load (NFR-3), because assets now come over the internet from Vercel's edge.

| Environment | Where the browser ran | Playwright and browsers | App served from |
|---|---|---|---|
| **Local P10** (P10 final gate, 2026-12-11) | macOS 13, 8 GB | 1.57.0: Chromium 143, Firefox 144, WebKit build 2140 | `next start` on localhost |
| **Local P11** (`npm run verify` with the P11 changes, 2026-12-11) | as Local P10 | as Local P10 | as Local P10 |
| **CI** ([run 48631590213](https://github.com/hasannayeeem/visual-website-builder/actions/runs/48631590213), commit `282ff4d`) | GitHub-hosted `ubuntu-24.04` | 1.64.1: Chromium 156, Firefox 157, WebKit 27.2 | `next start` on the runner |
| **Deployed** (2026-12-11, commit `282ff4d`) | macOS 13, 8 GB (the same machine as Local) | 1.57.0, as Local | `https://visual-website-builder-one.vercel.app` (Vercel, Hobby) |

**Latency, p95 in ms: approximation / Event Timing** (in brackets: how many of the 50 inputs produced an Event Timing entry of 16 ms or more)

| Measure | Local P10 | Local P11 | CI | Deployed |
|---|---|---|---|---|
| Chromium edit | 40.0 / **64** ❌ | 40.9 / **64** (25/50) ❌ | 37.4 / **56** (33/50) ❌ | 41.4 / **72** (27/50) ❌ |
| Chromium undo | 14.9 / 32 | 30.1 / **56** (1/50) ❌\* | 30.3 / **64** (7/50) ❌ | 30.3 / **64** (2/50) ❌\* |
| Chromium redo | 27.8 / 32 | 30.1 / **64** (1/50) ❌\* | 15.0 / 48 (50/50) | 30.1 / < 16 (0/50) |
| Firefox edit | 11 / < 16 | 12 / 16 (1/50) | 12 / < 16 (0/50) | 23 / **80** (7/50) ❌ |
| Firefox undo | 21 / 16 | 20 / 16 (31/50) | 15 / < 16 (0/50) | 18 / 16 (17/50) |
| Firefox redo | 25 / 24 | 20 / 16 (35/50) | 16 / < 16 (0/50) | 19 / 16 (9/50) |
| WebKit edit | 38 / unsupported | 38 / unsupported | 29 / 24 (42/50) | 39 / unsupported |
| WebKit undo | 46 / unsupported | 45 / unsupported | 24 / 24 (34/50) | **55** ❌ / unsupported |
| WebKit redo | 46 / unsupported | 45 / unsupported | 19 / 16 (23/50) | 45 / unsupported |

\* Only 1 or 2 of the 50 inputs produced an Event Timing entry. The status follows the harness's conservative reading: p95 over the reported entries. Over all 50 inputs, where unreported inputs took under 16 ms, the p95 would be **under 16 ms**. See §6.

**Initial load, LCP max over 10 cold loads in ms: empty storage / 200-node document** (target < 2,500)

| Browser | Local P10 | Local P11 | CI | Deployed |
|---|---|---|---|---|
| Chromium | 280 / 392 | 280 / 392 | 288 / 400 | 964 / 1,224 |
| Firefox | 326 / 529 | 324 / 493 | 312 / 523 | 1,573 / 1,614 |
| WebKit | unsupported | unsupported | 67 / 102 | unsupported (FCP max 389 / 301) |

**What this shows**
- **Chromium edits miss the target everywhere by Event Timing (56–72 ms)**, while the approximation stays at 37–41 ms. The P10 finding holds on newer Chromium and on Linux, so it is not specific to the development machine.
- **Undo/redo in Chromium** reads 56–64 ms by Event Timing in the P11 local run, in CI and on the deployment, but only a few inputs (1, 7 and 2 of 50) produced entries at all. The P10 local run read 32 ms. The finding is recorded, not explained, and it depends on how the p95 is read (§6).
- **The deployed run's new misses** (Firefox edit Event Timing 80 ms over 7 entries; WebKit undo approximation 55 ms) both come from one run on the development machine. The same metrics were within target in CI and in the earlier local runs. They are recorded as measured, and the run was not repeated to get a pass.
- **Initial load meets NFR-3 everywhere it is measurable.** It rises from about 0.4 s locally to 1.0–1.6 s from the deployment, which is expected once assets travel over the network. WebKit reports LCP only with the newer CI build.
- **Bundle (the code a first visit downloads):** 1,492.8 KiB of JavaScript, 473.1 KiB gzip (level 9) in the local and CI builds. The deployed copy is 1,493.3 KiB, served with Brotli at 483.6 KiB. Vercel builds the app itself, so its chunk names differ from the local build. Method: `npm run bundle-size`, plus the sizes as served, fetched from the deployment.
