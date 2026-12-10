# Learning report: AI-assisted engineering of a visual website builder

A summary of what this project set out to do, how it was built with an AI coding agent under human control, what the evidence shows, and what did not work. It condenses the phase-by-phase record; details and raw evidence live in [PLAN.md](../PLAN.md), the [learning log](learning-log.md) and [PERFORMANCE.md](PERFORMANCE.md).

> **About the numbers.** Every figure here comes from a recorded run, review or commit. Time was not logged per phase, so this report does not estimate time saved. Productivity is described through recorded counts: tests, findings, review rounds and corrections.

## 1. Objectives and outcome

**Goal:** a client-side visual editor (Next.js, TypeScript, Ant Design, Zustand, dnd-kit, Zod), and a demonstration that AI assistance can be used with professional discipline: decisions written before code, claims backed by evidence, and a human reviewing every phase.

**Delivered (P0–P10):**
- 23 functional requirements: editing, drag and drop, undo/redo, responsive preview, autosave, JSON import/export, secure HTML export and a rule-based inspector.
- 12 measurable non-functional requirements with recorded evidence.
- 12 user stories, each covered by E2E tests.
- Final local verification (2026-12-11): 1,437 unit and component tests, 354 E2E tests on Chromium, Firefox and WebKit, and 98.57% line / 91.65% branch coverage.

**Deployed:** <https://visual-website-builder-one.vercel.app>, from GitHub `main`, with mandatory CI.

**Not met** (accepted, documented limitations, see §9 and §11):
- NFR-1 (edit latency) in Chromium, by Event Timing: 56–72 ms at p95 across local, CI and deployed runs, against a 50 ms target.
- NFR-2 (undo/redo latency) in Chromium, by Event Timing: 56–64 ms in CI, on the deployment and in the final local run, read conservatively from the 1–7 of 50 inputs that were slow enough to be recorded.
- The deployed run's WebKit undo (55 ms) and Firefox edit Event Timing (80 ms) misses, from a single run.
- All are accepted by the human as limitations for delivery, not passes. The thresholds and the measurement rule are unchanged.

## 2. Architecture outcomes

The 13 ADRs are indexed in the [learning log](learning-log.md#2-decision-index). Looking back:

| Decision | Outcome |
|---|---|
| Framework-independent `core/` (ADR-003), enforced by lint | Held for the whole project. Domain logic, the history, the validation pipeline, the HTML serializer and the inspector rules are pure TypeScript with their own unit tests. The boundary lint was first proved by a deliberate violation. |
| Zod as the single source of types (ADR-006) | Types and validation never drifted. It cost one library gap: the `__proto__` record key, handled in P4. |
| Snapshot undo/redo with coalescing (ADR-002) | Specified as a table before coding (SPEC §6.2). Each row has its own test, plus a model-based oracle checked over 16,000 random steps. |
| Hand-written HTML serializer (ADR-007) | Every output byte is reviewable. The security suite (NFR-8) tests exactly what ships. |
| Scoped canvas instead of an iframe (ADR-004) | Simpler, and enabled the P7 auto-fit canvas. Parity between canvas, preview and export needed explicit tests, and a manual review still found one parity bug (§7). |
| Toolchain pinned to the latest *compatible* versions (ADR-011, ADR-013) | Kept the build reproducible on an older macOS. The cost is an older local Playwright and a CI-only override for newer browsers. |

## 3. Prompting: basic, structured and context-driven

| Level | What was used | Observed effect |
|---|---|---|
| **Basic** | Plain task requests ("implement X") | Only used inside an already-approved plan; on its own it leaves scope and stop points to the model |
| **Structured** | Role and constraints up front, "do not write code yet", explicit stop points ("wait for my approval"), clarifying questions with recommended answers, numbered correction lists | P0: 14 ambiguities listed and 4 questions with recommended answers. The human's 8 numbered architectural corrections were applied without back-and-forth. |
| **Context-driven** | Standing rules in [AGENTS.md](../AGENTS.md) and [CLAUDE.md](../CLAUDE.md); phase prompts that cite PLAN sections and FR/NFR IDs instead of restating them; a reusable review skill | Later phases could be started with short prompts, because scope, thresholds and checkpoints already lived in versioned files |

## 4. PRD, specification and plan before code

- **[PRD](PRD.md)** defines *what*: FR-1–FR-23, NFR-1–NFR-12 with measurable thresholds, and US-1–US-12. Thresholds live only there.
- **[SPEC](SPEC.md)** defines *how*: architecture, data model, the history table (§6.2), the validation order (§9.3) and export escaping (§11).
- **[PLAN](../PLAN.md)** sets the order: 12 phases, each with tasks, acceptance criteria, and an evidence table that says "not run" until a command has run.
- A P0 consistency check confirmed that every FR maps to a user story and a phase, with 0 undefined IDs and 0 broken links.
- **Effect:** when implementation found the spec wrong or incomplete, the change was proposed and approved first. Examples: the `drop.ts` location to avoid an import cycle (P6), the heading-size amendment (P9), and the gate split (P10).

## 5. Context management with AGENTS.md and CLAUDE.md

- **AGENTS.md** is the canonical, tool-agnostic rule set: approved dependencies, layer boundaries, conventions, approval checkpoints and the definition of done.
- **CLAUDE.md** adds only agent-specific workflow, and `next.config.ts` (`agentRules: false`) stops the framework from injecting its own rules into it.
- **Single sources of truth** keep AI-written documents consistent: dependencies are listed only in AGENTS §3, thresholds only in PRD §4, history only in SPEC §6.2.
- **A skill for procedures, not rules:** the review procedure became a versioned, human-invoked skill (`/phase-review`, ADR-012) instead of more always-loaded rules.

## 6. Test-driven development

- `core/` and `state/` were written test-first, with the red phase recorded for every cycle.
- **Tests were proven to have teeth** by deliberately breaking the code:
  - P2: removing a prototype-pollution guard failed 17 tests.
  - P4: 12/12 mutants detected, after one regression test was added for a mutant that had crashed the suite.
  - P8: 9/9 mutants detected.
  - P10: 4/4 mutants detected for the render-scope fix.
- **Randomised tests** count outcomes per operation, so they cannot pass without exercising every branch.
- **Every bug fix adds a regression test.** Two P3 test failures turned out to be test bugs; the lesson was to check the test against the spec before touching approved behaviour.

## 7. Human in the loop

- **Approval gates:** before each phase and its closure, dependency changes, schema changes, spec deviations, weakening tests or thresholds, commits, pushes and deployments (AGENTS §8).
- **The human found what the automated suite could not:**
  - P5: Ant Design deprecation warnings.
  - P7: the first round found four layout defects, three of them with one root cause. 165 green E2E tests had checked controls by role, never by on-screen geometry, which led to 24 new geometry tests. Two later rounds asked for redesigns: a compact toolbar and the auto-fit canvas.
  - P8: a Button that stretched in the export. The parity test compared the export with *preview*, which had the same bug.
- **The human set scope and corrected direction:** 8 architectural corrections in P0, the auto-fit canvas decision (P7-D9), the 2-worker gate (P8), and the acceptance of the Chromium latency limitation (P10).

## 8. Independent AI reviews

- **How:** the `/phase-review` skill runs in a **fresh session started by the human**, not by the agent that built the phase. It is review-only and reports PASS, FAIL or BLOCKED with findings and `file:line` evidence.
- **Validated first:** in a disposable copy with four seeded defects, it found all four at the right locations, and it rejected invalid and injected input.
- **Recorded outcomes:**

| Phase | First review | After remediation |
|---|---|---|
| P7 | PASS (F1–F7 resolved or deferred) | — |
| P8 | PASS (F1–F5, 1 Medium) | PASS (N1–N3, Low) |
| P9 | FAIL (F1 High) | PASS |
| P10 | BLOCKED (R1–R2 High: gate red under load, Firefox flake) | Follow-up work, then accepted with limitations |

- **Lesson:** reviews are samples, not audits. Two runs over the same phase each found a valid issue the other missed.

## 9. Performance profiling and optimization

Summary of [PERFORMANCE.md](PERFORMANCE.md):
- **Measurement:** a 200-node fixture and a 100-entry history. Two latency measures are kept apart: a next-paint approximation (asserted) and Event Timing (reported). A target counts as met only when both pass wherever Event Timing exists.
- **Found by profiling, fixed test-first:**
  - Every edit re-rendered all 200 canvas frames.
  - Every keystroke re-rendered all 19 property fields. Median **handler** time fell from 13.6 ms to 4.3 ms.
- **Process change:** performance tests run in their own mandatory single-worker stage with zero retries, because parallel test load pushed p95 to 50–87 ms.
- **Honest outcome:** Chromium text-edit latency is still 64 ms by Event Timing. The main thread is idle during the delay and the root cause is unknown, so it is documented, not hidden. P11 confirmed it on Linux CI with newer Chromium (56 ms) and on the deployment (72 ms).

## 10. Cross-browser, accessibility and security verification

- **Cross-browser (NFR-6):** the full E2E suite runs on Chromium, Firefox and WebKit. The local runs use pinned browser builds; CI uses newer ones (Playwright 1.64.1, ADR-013). The latest 1.65.x was tried first and rejected for an upstream Firefox crash.
- **Accessibility (NFR-4, NFR-5):** axe scans the editor, every overlay, preview at 3 widths and the exported HTML, with 0 serious or critical violations. This surfaced real defects: colour contrast in P5 and P9, label-in-name (WCAG 2.5.3) and a tooltip-label case in P10. A keyboard-only journey covers add → edit → reorder → undo/redo → preview → export.
- **Security (NFR-8, NFR-11):**
  - context-specific escaping, a URL allowlist and validated CSS in the export, with no scripts;
  - an attack-payload corpus that every release must neutralise;
  - no `dangerouslySetInnerHTML` (lint-enforced);
  - an E2E check that core flows make no network requests;
  - no secrets in client code.

## 11. CI/CD and deployment

- **CI** (GitHub Actions, `ubuntu-24.04`) has two mandatory jobs, both required by branch protection on `main`:
  - `verify`: format, lint, typecheck, unit tests with coverage, a build that fails on any warning, bundle size, and functional E2E on 3 browsers (retries allowed);
  - `performance`: the latency and load tests alone, with 1 worker and 0 retries.
- **The first green run took three attempts, and each failure was investigated, not retried:**
  1. The warnings-as-errors build check caught Next's "No build cache found" notice. Fixed with the build cache Next documents, plus an exemption for exactly that notice (approved).
  2. Playwright 1.65.2's Firefox 159 crashed 27 of 114 Firefox tests on every attempt. The traces matched an open upstream regression ([microsoft/playwright#43967](https://github.com/microsoft/playwright/issues/43967)), so CI was pinned to 1.64.1 (approved, ADR-013). No test changed.
  3. [Run 48631590213](https://github.com/hasannayeeem/visual-website-builder/actions/runs/48631590213) passed: 1,437 unit tests, 342/342 functional E2E, 12/12 performance tests.
- **Playwright versions:** local runs keep 1.57.0, because macOS 13 gets no newer browser builds. CI installs 1.64.1 without saving it, so CI evidence comes from newer browsers (Chromium 156, Firefox 157, WebKit 27.2).
- **Deployment:** Vercel Hobby (no cost), imported from GitHub; production deploys from `main`. The deployed commit `282ff4d` was confirmed through Vercel's commit status.
- **Deployed verification:** all 342 functional E2E tests passed against the production URL with zero retries. That includes the network test (no request outside the app's own origin) and every accessibility scan.
- **Performance in three environments** (details in [PERFORMANCE.md §7](PERFORMANCE.md#7-phase-11-ci-and-deployed-measurements)):
  - Initial load meets the target everywhere it is measurable.
  - Chromium edit latency misses by Event Timing in all three environments. Chromium undo/redo misses by Event Timing in CI, on the deployment and in the final local run, but only by the conservative reading (the p95 of the few reported slow inputs). Both are accepted limitations.
  - The single deployed run also recorded WebKit undo at 55 ms and Firefox edit Event Timing at 80 ms.
- **Retries recorded, not hidden:** in CI, two WebKit functional tests passed only on retry (`edit-properties:9` and `html-export:134`). Run 2 had a different WebKit retry (`import-export:6`). They stay in the record as flaky, not as clean passes.

## 12. Engineering lessons

- **A test counts as evidence only after it has been seen failing.** Mutation checks are cheap proof.
- **Wait on the thing that consumes the input, not a side effect of it.** The dnd-kit keyboard listener (post-P7) and the Ant Design dialog animation (P10) were both races that looked flaky until the real readiness signal was found.
- **Measure before optimising, and split the measurement.** The Event Timing breakdown into input delay, processing and presentation pointed at the real defect, while a single number hid it.
- **Passing streaks prove little.** 190 targeted repeats never reproduced a flake that a reproduction-on-purpose explained in 5 of 5 tries.
- **Write the case study and re-derive its numbers.** Doing so caught two overstatements in my own plan text (P10).

## 13. Limitations of AI-assisted development observed here

- **It claims too readily unless forced not to.** Defaults such as "not yet verified", "not run" and "evidence or it didn't happen" had to be written into the rules. Even so, two numbers in my P10 plan text were overstated until re-checked against the logs.
- **It tests what it modelled, not what the user sees.** The geometry and parity bugs (P7, P8) passed hundreds of AI-written tests.
- **Diagnostics can mislead.** A first render-attribution heuristic blamed the whole app. A `catch(() => false)` turned an ambiguous locator into "never reached". A stale server on a shared port served an old build.
- **It does not see its own context bias.** Meaningful independent review needed a fresh session started by the human.
- **Unsafe shortcuts need a human veto.** An early mutation-testing approach edited source in place (P3) and was replaced with an isolated one.
- **No time-saved figure.** Time was not measured, so no productivity percentage is claimed.

## 14. Recorded productivity evidence

| Measure (from PLAN and the learning log) | Value |
|---|---|
| Phases completed with human sign-off | 11 (P0–P10); P11 pending final review |
| ADRs | 13 |
| CI runs to the first green run (each failure investigated) | 3 |
| Unit and component tests | 1,437 |
| E2E tests (3 browsers) | 354 |
| Independent reviews | 4 phases (P7–P10), 6 review runs including follow-ups |
| Human manual-review rounds that required changes | P5 (1), P7 (3), P8 (1) |
| Deliberate mutations detected | P2 guard (17 tests failed), P4 12/12, P8 9/9, P10 4/4 |
