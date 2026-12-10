# Visual Website Builder

A browser-based visual editor for composing single-page websites, built with Next.js, TypeScript and a framework-independent core, and engineered phase by phase with a documented, human-reviewed AI-assisted workflow.

**Live demo:** <https://visual-website-builder-one.vercel.app> · **CI:** [GitHub Actions](https://github.com/hasannayeeem/visual-website-builder/actions/workflows/ci.yml)

> **Status:** complete. All 12 phases (P0–P11) are done and signed off (2026-12-11). Some performance targets are not met in some browsers and environments; these are documented as limitations, not passes (see [Known limitations](#known-limitations)).

![The editor at 1920 × 1080: the component library on the left; the canvas with a landing page in labelled Sections; a selected heading with its node toolbar; the Properties tab beside the Inspector tab on the right; undo/redo, duplicate and delete, the Desktop, Tablet and Mobile width selector, Import JSON, Export, New page and Preview in the header](docs/screenshots/editor.png)

## Contents
- [Features](#features)
- [Screenshots](#screenshots)
- [Architecture](#architecture)
- [Tech stack](#tech-stack)
- [Getting started](#getting-started)
- [Testing and quality](#testing-and-quality)
- [Performance & Engineering Quality](#performance--engineering-quality)
- [How it was built](#how-it-was-built)
- [Case study: Phase 7 layout and auto-fit canvas](#case-study-phase-7-layout-and-auto-fit-canvas)
- [Roadmap](#roadmap)
- [Known limitations](#known-limitations)
- [Documentation](#documentation)
- [License](#license)

## Features

| Area | Implemented |
|---|---|
| Components | Heading, Text, Image, Button and Section. Sections sit at the root; leaves sit inside Sections (no nesting), enforced by a single placement rule. |
| Editing | Add by click or drag, select, edit, delete, duplicate, reorder, and move leaves between Sections. Move up/down buttons as a non-drag alternative. |
| Properties | Content, typography (predefined font stacks), colour, spacing, alignment and Section layout; page title, description and language. Every value is validated. |
| Undo/redo | Snapshot history with a 100-step limit; typing in a field is merged into one step; toolbar buttons and keyboard shortcuts that don't interfere with text editing. |
| Drag and drop | Pointer and keyboard dragging (dnd-kit) with an insertion indicator, rejected-drop feedback and screen-reader announcements. |
| Persistence | Autosave to `localStorage` with a visible status; restore through a validation pipeline; recovery when stored data is invalid, too new or unavailable (the original is never overwritten without consent); multi-tab conflict handling; JSON import/export; reset. |
| Responsive preview | Desktop (1280 px), Tablet (768 px) and Mobile (375 px) frame widths; the frame is scaled down to fit the window, never up; a read-only preview mode without editor chrome. |
| HTML export | "Export" → "Export HTML" downloads one standalone `.html` file: one embedded stylesheet, no scripts or event handlers, deterministic output, and styles shared with the canvas. Text and attributes are escaped for their context, and links and image sources must pass a URL allowlist (unsafe links become plain text; unsafe images are left out). Tested against a corpus of attack payloads in every user-controlled field. Remote images still load from their URLs. |
| Inspector | An "Inspector (n)" tab beside Properties lists accessibility, SEO, design and security issues from 12 rules (image alt text, button labels, WCAG AA contrast, heading order, one `h1`, page title and description, unsafe URLs, buttons without links, empty Sections, small fonts, too many font families), grouped by severity. It re-runs automatically 300 ms after each edit, or on demand; activating an issue selects and scrolls to its component. Messages never repeat user content; no data leaves the browser. |

The project contains **no AI features**: "AI-assisted" describes how it was built. The inspector is rule-based; a future language-model provider is specified as an interface only, to run server-side.

## Screenshots

| | |
|---|---|
| ![The Inspector tab listing one error, an image missing alt text, and one warning, a Button without a link](docs/screenshots/inspector.png) | ![Editing at the Mobile width: a row of three buttons wraps, and the selected Button's properties are shown](docs/screenshots/mobile-row-wrap.png) |
| **Inspector:** issues grouped by severity, each with a fix hint. | **Mobile (375 px) while editing:** a row Section wraps its buttons; the selected Button's properties are on the right. |
| ![Preview mode at the Tablet width, without editor controls](docs/screenshots/preview-tablet.png) | ![A pointer drag in progress, with the insertion indicator and drag label](docs/screenshots/drag-and-drop.png) |
| **Preview mode (Tablet, 768 px):** content only, no editor chrome. | **Drag and drop:** reordering a card, with the insertion indicator and drag label. |
| ![The 1280 px Desktop frame scaled to 54% to fit a 1280 px window, with page settings shown](docs/screenshots/auto-fit-1280.png) | |
| **Auto-fit:** the 1280 px Desktop frame drawn at 54% in a 1280 px window. | |

The screenshots were taken on 2026-12-11 from the production deployment (commit `282ff4d`) with Playwright, at the window sizes shown. Nothing was mocked up, and no application code was changed for them.
- The landing page is fictional demo content loaded as a saved document; the illustration is a self-made SVG.
- The main screenshot includes one real edit made in the Properties panel (heading font size 46 → 52 px), so undo is enabled.
- For the Inspector screenshot, two issues were created in the editor: the illustration's alt text was cleared, and a Button was added to the last Section.
- The editor has no separate layer tree; the component hierarchy is shown on the canvas, with labelled Sections and their components inside.

## Architecture

The code is split into layers with one-way dependencies. The rules are enforced by ESLint (`no-restricted-imports`), so a React import in `core/` fails `npm run lint` (verified with deliberate violations in P1).

```mermaid
flowchart TB
  app["app/<br/>Next.js route, layout, providers"]
  features["features/<br/>React + Ant Design UI<br/>editor · canvas · properties · preview · dnd · persistence UI"]
  state["state/<br/>Zustand vanilla store<br/>applyEdit · history · persistence controller"]
  platform["platform/<br/>browser adapters<br/>localStorage · file download/read · storage events · clock · ids"]
  core["core/<br/>pure TypeScript + Zod<br/>model · operations · placement · registry · style · history · persistence pipeline · URL policy"]

  app --> features
  features --> state
  features --> platform
  features --> core
  state --> core
  platform --> core
```

**One edit path.** Every document change follows the same route:

```mermaid
flowchart LR
  ui["UI action<br/>(click, drag, field, shortcut)"] --> edit["store.applyEdit"]
  edit --> op["pure operation<br/>(core/model)"]
  op --> hist["history.record<br/>(merge, cap 100)"]
  hist --> render["re-render<br/>canvas + panels"]
  hist --> save["autosave<br/>(debounced)"]
  load["localStorage / JSON file"] --> pipe["validation pipeline<br/>parse → envelope → version → schema → invariants"]
  pipe -->|valid| replace["replace document<br/>(clears history)"]
  pipe -->|invalid| recover["recovery banner<br/>(original kept)"]
```

**Key decisions** (full records in the [learning log](docs/learning-log.md#3-architecture-decision-records)):
- **Normalised document model:** `{ page, rootIds, nodes }`, so moves and lookups don't walk a tree (ADR-001).
- **Snapshot undo/redo:** immutable snapshots with a 500 ms sliding merge window per field, so a typed word is one undo step (ADR-002).
- **Framework-free core:** all domain logic is pure TypeScript and Zod; time and IDs are injected, so it is deterministic under test (ADR-003).
- **Zod as the single source of truth:** types come from schemas, and the same schemas validate stored and imported data (ADR-006).
- **Ordered validation pipeline with a version envelope:** future versions are rejected rather than downgraded, and invalid data is never silently destroyed (ADR-008).
- **Registry-driven components:** each type's behaviour lives in one core definition; React renderers are an exhaustive `Record<ComponentType, …>`, so a missing renderer is a type error.

## Tech stack

| Kind | Packages (pinned exactly) |
|---|---|
| App | Next.js 16 (App Router), React 19, TypeScript 6.0 (strict) |
| UI | Ant Design 6, @dnd-kit |
| State and validation | Zustand 5 (vanilla store), Zod 4 |
| Testing | Vitest 5 + Testing Library + jsdom, Playwright 1.57 + axe-core |
| Quality | ESLint 9 (`eslint-config-next`), Prettier |

The dependency list is closed: adding a package needs an explicit approval ([AGENTS.md §3](AGENTS.md#3-stack-and-approved-dependencies)). Some versions are held back deliberately; for example, Playwright stays on 1.57 because newer releases have no browser builds for macOS 13.

## Getting started

**Requirements:** Node.js **24.15 or newer** (see `.nvmrc`) and npm.

```bash
nvm use                 # Node 24
npm ci                  # install the locked dependency tree
npm run dev             # http://localhost:3000
```

To run the end-to-end tests, install the Playwright browsers once:

```bash
npx playwright install chromium firefox webkit
```

| Command | Purpose |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm run start` | Production build / serve |
| `npm run typecheck` | TypeScript, no emit |
| `npm run lint` | ESLint, including the layer-boundary rules (0 warnings allowed) |
| `npm run format:check` | Prettier check |
| `npm run test` | Unit and component tests (Vitest) |
| `npm run test:coverage` | Tests with enforced coverage thresholds |
| `npm run e2e` | Playwright on Chromium, Firefox and WebKit against a production build |
| `npm run verify` | The full gate: format → lint → typecheck → coverage → build → E2E |

No environment variables, accounts or network services are needed. Everything runs locally in the browser.

## Testing and quality

Results of the last full local verification (2026-12-11, Phase 11; macOS 13, pinned browser builds; exit 0 in 581 s). It ran the `npm run verify` chain: functional E2E with 2 Playwright workers, then the performance tests alone on 1 worker:

| Check | Result |
|---|---|
| Unit and component tests | **1437 passed** in 69 files |
| End-to-end tests | **354 passed** on Chromium, Firefox and WebKit: 342 functional + 12 performance |
| Coverage, overall | 98.57% lines · 91.65% branches · 97.23% statements |
| Coverage thresholds (enforced) | `core/**` ≥ 90% lines and ≥ 85% branches; overall ≥ 75% lines |
| Types, lint, formatting | 0 errors, 0 warnings, Prettier-clean |

**What the tests cover**
- **History semantics:** every row of the specified undo/redo table, plus property-based (randomised) tests of the document operations and the store.
- **Validation pipeline:** each failure path (unparseable, bad envelope, future version, schema, invariants), with storage seeded with bad data in E2E.
- **Drag and drop:** pointer and keyboard drags, rejected drops, and drags at fractional canvas scales.
- **Accessibility:** axe scans of the editor and preview mode (no serious or critical violations); controls tested through roles and labels.
- **Layout:** controls asserted visible, unclipped and not covered at 1920, 1440, 1280 and 1024 px window widths.
- **Inspector:** positive, negative and boundary tests for every rule; contrast reference values computed independently; race tests for debounced, aborted, stale and failed runs; computed-style parity of the inspector's font assumptions in edit, preview and export across all three browsers; inspector runs never enter undo history.
- **Regression tests:** every bug fix adds a regression test; for the Phase 7 fixes, each new test was confirmed to fail without its fix.

**Phase 10 measurements** (follow-up gate, 2026-12-11; local, macOS 13, pinned browser builds; details and every run, including the earlier ones, in [PLAN.md](PLAN.md#p10--hardening-e2e-accessibility-performance-cross-browser)):

| Target (PRD) | Performance stage, 1 worker (p95) | Status |
|---|---|---|
| Edit latency p95 < 50 ms, 200 nodes | Approximation: Chromium 40 ms · Firefox 11 ms · WebKit 38 ms. Event Timing: Chromium **64 ms** · Firefox < 16 ms · WebKit unsupported | **Not satisfied in Chromium: accepted known limitation.** Event Timing exceeds the target for text edits; the cause is unknown; re-measured in P11. Met by both measures in Firefox; WebKit approximation only |
| Undo/redo p95 < 50 ms, full history | Approximation (worst of undo and redo): Chromium 28 ms · Firefox 25 ms · WebKit 46 ms (44 ms on confirmation). Event Timing: Chromium 32 ms · Firefox 24 ms | Met in Chromium and Firefox by both measures; WebKit approximation only, thin margin |
| Initial load LCP < 2.5 s | Chromium ≤ 392 ms · Firefox ≤ 529 ms | Met in Chromium and Firefox; **unverified in WebKit**, which does not report LCP |
| axe: 0 serious or critical | Editor, every overlay, preview at 3 widths and exported HTML, in 3 browsers | Passed |
| Keyboard-only journey | Add → edit → reorder → undo/redo → preview → export, in 3 browsers | Passed |
| No network in core flows | 0 app-generated requests after load | Passed |

**Phase 11: CI and the deployment** (single runs, 2026-12-11; per-environment tables in [docs/PERFORMANCE.md §7](docs/PERFORMANCE.md#7-phase-11-ci-and-deployed-measurements)):

| Check | CI: GitHub Actions, Ubuntu 24.04, Playwright 1.64.1 (Chromium 156, Firefox 157, WebKit 27.2) | Deployed: production URL, tested from macOS 13 with Playwright 1.57.0 |
|---|---|---|
| Unit tests and coverage | 1,437 passed; 98.57% lines · 91.65% branches | — |
| Build | No warnings (one documented exemption: Next's "No build cache found" notice) | Built by Vercel from `main` (`282ff4d`) |
| Functional E2E, 3 browsers | 342/342 (2 WebKit tests passed only on retry) | 342/342, zero retries |
| No requests outside the app's origin | Passed | Passed |
| axe: 0 serious or critical | Passed | Passed |
| Edit latency, Event Timing p95 | Chromium **56 ms** ❌ · Firefox < 16 · WebKit 24 | Chromium **72 ms** ❌ · Firefox **80 ms** ❌ (7 of 50 inputs) · WebKit unsupported |
| Undo/redo, worst p95 (approximation / Event Timing) | Chromium 30 / **64 ms** ❌ · Firefox 16 / < 16 · WebKit 24 / 24 | Chromium 30 / **64 ms** ❌ · Firefox 19 / 16 · WebKit **55 ms** ❌ / unsupported |
| Initial load, LCP max | ≤ 523 ms | ≤ 1,614 ms (WebKit: unsupported) |
| JavaScript a first visit downloads | 1,492.8 KiB raw, 473.1 KiB gzip | 1,493.3 KiB raw, 483.6 KiB as served (Brotli) |

Two latency measures are reported. The asserted one is a next-paint approximation: from the input event to the first frame after the change is in the DOM. It does not prove when pixels reach the screen. Event Timing (Chromium and Firefox) includes presentation; a target counts as met only when both are below it where Event Timing exists. The performance tests are tagged `@perf` and run in their own single-worker stage after the functional suite: `npm run e2e:perf` (part of `npm run e2e` and `npm run verify`).

## Performance & Engineering Quality

Highlights from Phase 10 (local measurements on pinned browser builds; the full case study, method and limitations are in [docs/PERFORMANCE.md](docs/PERFORMANCE.md)):

- **Found and removed unnecessary re-rendering.** Every property edit re-rendered all 19 field editors, because the panel and each field subscribed to the whole document. With granular subscriptions and structural value comparison, the median event-handler time per keystroke fell from **13.6 ms to 4.3 ms** (about 68% less), with invalid-draft behaviour unchanged.
- **Protected by tests written first:** a render-scope test that failed before the fix, and 4 of 4 deliberate code mutations detected.
- **Mandatory, isolated performance stage:** functional E2E runs first, then the latency and load benchmarks on one worker, with unchanged thresholds.
- **Final verification (2026-12-11):** 1,437 unit tests and 354 E2E tests (Chromium, Firefox, WebKit) passed; 98.57% line and 91.65% branch coverage.
- **Not everything is met.** Chromium text-edit latency misses the 50 ms target by Event Timing locally (64 ms), in CI (56 ms) and on the deployment (72 ms); the cause is unknown, and it is accepted as a limitation. Phase 11 found more misses, listed under [Known limitations](#known-limitations).

Handler time is only part of the total interaction latency; the case study keeps the two apart.

## How it was built

The application was built with an AI coding agent (Claude Code) working under written rules, with a human owning every decision. The goal was to show that AI assistance can be used with the same discipline expected from a professional team.

**Documents before code.** Requirements, design and plan were written and approved before the first line of application code:
- [PRD](docs/PRD.md): functional requirements, non-functional requirements with measurable targets, user stories.
- [SPEC](docs/SPEC.md): architecture, data model, exact history semantics, validation order, export security rules.
- [PLAN](PLAN.md): 12 phases (P0–P11), each with tasks, acceptance criteria and an evidence table.
- [AGENTS.md](AGENTS.md): the rules every agent follows: approved dependencies, layer boundaries, conventions, approval checkpoints, definition of done.

**The loop for every phase**

```
plan → human approval → failing tests → implementation → npm run verify
     → evidence recorded in PLAN → manual review in a browser → approval → commit
```

- **Human approval gates.** The agent stops for approval before starting or closing a phase, adding a dependency, changing the schema, deviating from the spec, weakening any test or threshold, and before any commit. Decisions are recorded with IDs (for example, P7-D9) and reasons.
- **Test-driven core.** `core/` and `state/` changes start with failing Vitest tests; UI features ship with component tests and E2E tests that follow the user stories.
- **Evidence, not claims.** Each phase records the commands run, pass/fail and key numbers; anything not run is recorded as "not run".
- **Manual UX review.** A human reviews each phase in a real browser. This found problems the automated suite did not (see the case study below), and each one became a regression test.
- **Honest learning log.** The [learning log](docs/learning-log.md) records where AI assistance helped and where it misled, including an unsafe mutation-testing approach in P3 that was replaced with an isolated one.
- **Final learning report.** The [learning report](docs/learning-report.md) condenses the whole project: architecture outcomes, prompting and context management, test-first work, human and independent AI reviews, verification, and the limits of AI assistance seen here.

## Case study: Phase 7 layout and auto-fit canvas

Phase 7 added responsive preview. It passed every automated check, then needed three rounds of manual review:

1. **The header clipped at narrower widths.** The Ant Design header has a fixed height; when the toolbar wrapped, rows were cut off. The suite had 165 green E2E tests, but they found controls by role and never checked their on-screen geometry. **Fix:** a content-sized header, plus 24 new E2E tests that assert each control is visible, unclipped and not covered, at four window widths.
2. **The toolbar was too wide.** It was redesigned into three groups (history and node actions, a centred width selector, document actions), with icon-only buttons and tooltips. The existing axe tests then caught two contrast failures in the new primary and hover styles, which were fixed with header-scoped colour tokens.
3. **The 1280 px Desktop frame forced horizontal scrolling on laptop screens.** The original decision (P7-D2) said "no transform scaling". After re-checking its reasons, a new decision (P7-D9) replaced it: the frame keeps its logical width and is scaled down to fit with a CSS transform, recalculated with a `ResizeObserver`. Supporting details:
   - The drag-and-drop hit-testing uses screen coordinates, so it works unchanged at any scale; E2E tests confirm drops at fractional scales.
   - Scroll positions are saved in page units, so leaving preview restores the same place even if the scale changed.
   - A read-only "Canvas N%" indicator sits outside the screen-reader live region, so resizing never causes announcements.

Each round followed the same loop: reproduce, plan, approve, test first, fix, full verification, manual re-review. The decisions and their trade-offs are in [PLAN.md (P7)](PLAN.md#p7--responsive-preview-and-preview-mode) and the [learning log (P7)](docs/learning-log.md#p7--responsive-preview-and-preview-mode-2026-12-07).

## Roadmap

| Phase | Scope | Status |
|---|---|---|
| P0–P7 | Documentation, tooling, core model, history, persistence, editor UI, drag and drop, responsive preview | ✅ Done |
| P8 | Secure standalone HTML export: escaping per context, URL allowlist, validated CSS, no scripts, attack-payload test corpus | ✅ Done |
| P9 | Rule-based inspector for accessibility, SEO, design and security issues; provider interface for a future server-side model | ✅ Done |
| P10 | Hardening: performance measurement, keyboard-only journey, cross-browser and accessibility sweep | ✅ Done, with documented limitations (Chromium edit latency unmet) |
| P11 | CI (GitHub Actions), Vercel deployment, learning report, demo script | ✅ Done, with documented limitations (latency misses in some browsers and environments) |

## Known limitations
- **The inspector is rule-based only.** It checks the 12 specified rules, not every WCAG criterion; a language-model provider is an interface, not implemented.
- **Button width is not configurable.** A Button is always as wide as its label (a deferred enhancement).
- **Local E2E runs use 2 workers.** On the development machine (macOS 13, older browser builds) the default parallelism times out intermittently; the cause is unproven.
- **Breakpoints are preview widths, not responsive styles.** Every property applies at all widths; layouts adapt through wrapping rows and fluid images. Per-breakpoint overrides are out of scope for the MVP.
- **Controls inside the canvas shrink with it.** When the frame is scaled down, its selection handles and node toolbars are drawn smaller.
- **Single document, stored in this browser only.** No accounts, sync or image upload; images are referenced by URL.
- **Chromium edit latency is not met.** Chromium's Event Timing, which includes presentation, reads 56–72 ms at p95 for text edits (local, CI and deployed), even though their script work is about 3–5 ms. The delay is after the main thread, and its cause is not established. Latency is measured in a separate single-worker stage, because parallel test workers on the 8 GB development machine pushed it above 50 ms.
- **Chromium undo/redo latency is not met by the conservative reading.** Event Timing reads 56–64 ms at p95 in CI, on the deployment and in the latest local run. Only 1–7 of 50 inputs were slow enough to be recorded at all, and the p95 is taken over those few ([details](docs/PERFORMANCE.md#6-limitations)). The earlier local run read 32 ms.
- **The deployed run had two more misses** (one run, not repeated): WebKit undo 55 ms by the approximation, and Firefox edits 80 ms by Event Timing (7 of 50 inputs). Both were within target in CI.
- **These latency misses are accepted limitations, not passes** (human decision, 2026-12-11). The 50 ms targets, the measurement method and the rule that both measures must pass are unchanged.
- **Browser versions differ by environment.** Local runs use Playwright 1.57.0, the newest with macOS 13 browser builds; there, WebKit reports neither Event Timing nor LCP. CI uses 1.64.1, because the latest release (1.65.x) bundles a Firefox build that crashes pages during accessibility checks ([microsoft/playwright#43967](https://github.com/microsoft/playwright/issues/43967)). CI moves up once a fixed release ships (ADR-013).
- **Some CI E2E tests needed a retry.** Two WebKit tests passed only on retry in the green CI run (`edit-properties:9`, `html-export:134`), and one in the run before it (`import-export:6`). Functional tests may retry in CI; performance tests never do.
- **An intermittent Firefox import-test failure was traced to test timing.** It was seen in gate runs, never in 190 targeted repeats. A click could land while the confirmation dialog's opening animation moved its button; this mechanism was reproduced on demand, and the tests now wait for the animation to end. The original failure had no trace, so the match is strong but not proven.
- **The Export menu opens with Enter, but ArrowDown does not move into it.** Tab does. This is AntD dropdown behaviour.
- Undo history is in memory and does not survive a reload (the document does).

## Documentation

| Document | Contents |
|---|---|
| [docs/PRD.md](docs/PRD.md) | Requirements (FR-1–FR-23), non-functional targets (NFR-1–NFR-12), user stories |
| [docs/SPEC.md](docs/SPEC.md) | Architecture and design specification |
| [PLAN.md](PLAN.md) | Phases, approved decisions, evidence tables |
| [docs/learning-log.md](docs/learning-log.md) | Architecture decision records, workflow, lessons per phase |
| [docs/PERFORMANCE.md](docs/PERFORMANCE.md) | Performance case study: method, the render-scope fix, results, limitations |
| [docs/learning-report.md](docs/learning-report.md) | Final learning report: architecture outcomes, AI workflow, reviews, lessons, limitations |
| [docs/demo-script.md](docs/demo-script.md) | 5–7 minute demo walkthrough |
| [AGENTS.md](AGENTS.md) / [CLAUDE.md](CLAUDE.md) | Rules for coding agents and contributors |

## License

[MIT](LICENSE)
