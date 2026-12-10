# PLAN — Implementation roadmap

| Field | Value |
|---|---|
| Current phase | **All phases complete. P0–P11 ✅ Done. P11 was signed off by the human on 2026-12-11** (PR #1 merged as `d817437`; CI green on `main`; deployed). Accepted limitations are listed in P10 and P11; unmet NFRs stay unmet. |
| Last updated | 2026-12-11 |
| Requirements / design | [PRD](./docs/PRD.md) · [SPEC](./docs/SPEC.md) · rules in [AGENTS.md](./AGENTS.md) |

**Rules for this plan:**
- Each phase is small and can be verified on its own.
- A phase starts only after human approval, and ends only after a human reviews its evidence (AGENTS.md §8).
- Evidence tables contain **real** results only; anything not run is recorded as "not run".
- **Commit hashes:** on 2026-12-07, before the first push, the author and committer email of every commit was changed to a GitHub noreply address. File contents, messages and dates are unchanged, but every hash changed. All hashes in this file, the learning log and the README are the rewritten ones; the commands in older evidence rows give the same results with them.
- NFR thresholds live in PRD §4. This plan references them by ID and does not restate them.

---

## Progress overview

| Phase | Title | Depends on | Status |
|---|---|---|---|
| P0 | Documentation | — | ✅ Done (approved 2026-12-02) |
| P1 | Project scaffold and tooling | P0 | ✅ Done (approved; commit `fb82876`) |
| P2 | Core model and component registry | P1 | ✅ Done (approved; commit `fae51d8`) |
| P3 | Store and undo/redo history | P2 | ✅ Done (approved; commit `f88609b`) |
| P4 | Persistence, validation pipeline, JSON import/export | P2, P3 | ✅ Done (approved 2026-12-07; commit `ebe98b7`) |
| P5 | Editor UI, properties, page settings, shortcuts | P3, P4 | ✅ Done (approved 2026-12-07; commit `c12de51`) |
| P6 | Drag and drop | P5 | ✅ Done (approved 2026-12-07; commit `49c8851`) |
| P7 | Responsive preview and preview mode | P5 | ✅ Done (approved 2026-12-07; commit `403b2dc`) |
| P8 | Secure HTML export | P2 (core), P5 (UI trigger) | ✅ Done (approved 2026-12-08; local gate: `verify` chain with 2 E2E workers) |
| P9 | Inspector | P2, P5, P8 (`safeUrl`) | ✅ Done (approved 2026-12-10; local gate: `verify` chain with 2 E2E workers) |
| P10 | Hardening: E2E, a11y, performance, cross-browser | P5–P9 | ✅ Done (accepted 2026-12-11, with documented limitations; Chromium NFR-1 unmet) |
| P11 | Deployment and demonstration | P10 | ✅ Done (signed off 2026-12-11; PR #1 merged as `d817437`; accepted latency limitations) |

Status legend: ⬜ Not started · 🟨 In progress · 🟦 Awaiting review · ✅ Done

### FR coverage map
| FR | Phase(s) | | FR | Phase(s) |
|---|---|---|---|---|
| FR-1 | P2, P5 | | FR-13 | P7 |
| FR-2 | P2, P5, P6 | | FR-14 | P7 |
| FR-3 | P5 | | FR-15 | P4, P5 |
| FR-4 | P2, P5 | | FR-16 | P4, P5 |
| FR-5 | P2, P5 | | FR-17 | P4, P5 |
| FR-6 | P2, P5 (buttons), P6 (drag) | | FR-18 | P4, P5 |
| FR-7 | P2, P6 | | FR-19 | P3, P5 |
| FR-8 | P2, P5 | | FR-20 | P8 |
| FR-9 | P2, P5 | | FR-21 | P9 |
| FR-10 | P2, P5 | | FR-22 | P9 |
| FR-11 | P3, P5 | | FR-23 | P9 |
| FR-12 | P5 | | | |

### NFR verification map
| NFR | First enforced or measured | Final evidence |
|---|---|---|
| NFR-1, NFR-2, NFR-3 | P10 (perf harness) | P10, re-measured on the deployed build in P11 |
| NFR-4, NFR-5 | P5 (smoke), P10 (full) | P10 |
| NFR-6 | P1 (config), P10 (full suite) | P10 |
| NFR-7 | P1 (thresholds configured), enforced from P2 | P10 |
| NFR-8 | P8 | P8 |
| NFR-9 | P4 | P4 (unit), P10 (E2E) |
| NFR-10 | P1 (boundary lint) | every phase |
| NFR-11 | P10 (no-network E2E assertion) | P10 |
| NFR-12 | P1 | every phase |

---

## P0 — Documentation
**Goal:** Agree the requirements, architecture, rules and roadmap before any code exists.
**Delivers:** the base for every FR and NFR.

**Tasks**
- [x] `docs/PRD.md`: objectives, FR-1…FR-23, NFR-1…NFR-12, scope, US-1…US-12
- [x] `docs/SPEC.md`: architecture, data model, registry, state, history, DnD, persistence, preview, export, inspector, edge cases, testing
- [x] `AGENTS.md`: shared agent rules (canonical dependency list and checkpoints)
- [x] `CLAUDE.md`: Claude-specific workflow; imports AGENTS.md
- [x] `PLAN.md`: this file
- [x] `docs/learning-log.md`: workflow, ADRs, Phase 0 entry

**Acceptance criteria**
- All six files exist; no application code, dependencies, Next.js scaffold or commits.
- Cross-references are consistent (see the evidence below).

**Verification:** `git status --short` (only docs untracked), plus a manual or grep cross-reference check.

**Evidence**
| Check | Result | Date |
|---|---|---|
| `git status --short -uall` shows only the 6 Phase 0 files | Pass | 2026-12-01 |
| Every US maps to FRs; every FR appears in the coverage map; no undefined IDs | Pass | 2026-12-01 |
| ADR refs, relative links, § references resolve | Pass | 2026-12-01 |
| Single sources: deps (AGENTS §3), NFR thresholds (PRD §4), history (SPEC §6.2), pipeline (SPEC §9.3) | Pass | 2026-12-01 |
| Full check list and details | learning log §4, "Phase 0 verification results" | 2026-12-01 |

**Review checkpoint:** a human reviews all six documents before P1 starts.

---

## P1 — Project scaffold and tooling
**Goal:** An empty but fully tooled Next.js app in which every verification command runs.
**Delivers:** NFR-10 (boundary lint), NFR-12, and the tooling for NFR-6 and NFR-7. **SPEC:** §2, §14.

**Tasks**
- [x] Scaffolding method (human decision): `create-next-app@16.4.6` (`--ts --eslint --app --src-dir --no-tailwind --skip-install --disable-git --no-react-compiler`) into a scratch directory. Only `tsconfig.json`, `eslint.config.mjs`, `next.config.ts`, `.gitignore` and `favicon.ico` were copied in, with no-overwrite copies. The scaffold's own `AGENTS.md`, README, sample SVGs, CSS module and Google-Fonts layout were discarded.
- [x] Install **exactly** the AGENTS.md §3 list with exact version pins. The lockfile is created but not committed (no commits in P1).
- [x] `tsconfig`: `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `noFallthroughCasesInSwitch`, target ES2022, path alias `@/*`.
- [x] ESLint (`eslint-config-next` + `eslint-config-prettier`) with `no-restricted-imports` layer rules for core, state, platform, features and app (SPEC §2.2).
  - In `core/`, browser globals and `Date.now` are also banned.
  - Project-wide: `react/no-danger`, `no-explicit-any` and `consistent-type-imports` are errors.
  - Violations were demonstrated and reverted (see evidence).
- [x] Prettier config: `singleQuote`, `printWidth: 100`. Markdown is excluded (ADR-011).
- [x] Vitest config:
  - project `node` for `src/core` and `src/state`; project `dom` (jsdom) for `src/features` and `src/platform`
  - `@vitejs/plugin-react`; jest-dom and `matchMedia` setup
  - v8 coverage with the NFR-7 thresholds (global 75% lines; `src/core/**` 90% lines and 85% branches)
- [x] Playwright config: chromium, firefox and webkit projects. `webServer` runs `npm run build && npm run start`, or start only when `PW_SKIP_BUILD=1` is set (used by `verify`).
- [x] `app/layout.tsx` with `AntdRegistry`; `app/page.tsx` renders the `'use client'` placeholder `features/editor/EditorShell`.
- [x] npm scripts from AGENTS.md §4, including `verify`; `.nvmrc` (24); `engines.node`.
- [x] Smoke tests:
  - `src/core/result.test.ts` (unit, for the `Result` helper required by AGENTS.md §6)
  - `src/features/editor/EditorShell.test.tsx` (component)
  - `tests/e2e/smoke.spec.ts` (E2E in 3 browsers)
- [x] `next.config.ts`: `agentRules: false`, so `next dev` cannot rewrite AGENTS.md. Template flags `cacheComponents` and `partialPrefetching` removed; this single-route client editor doesn't use them.

**Acceptance criteria**
- `npm run verify` passes on a clean checkout.
- The boundary lint rule is demonstrated (the violation fails, the revert passes).
- No dependency outside AGENTS.md §3.

**Verification:** `npm run verify`; `npm ls --depth=0`

**Evidence** (2026-12-02; macOS 13.5 arm64; Node 24.22.3 via nvm)
| Check | Command | Result |
|---|---|---|
| Full pipeline | `npm run verify` | ✅ exit 0: format:check, lint, typecheck, test:coverage, build and e2e all passed |
| Formatting | `npm run format:check` | ✅ "All matched files use Prettier code style!" |
| Lint (NFR-12) | `npm run lint` (`--max-warnings=0`) | ✅ 0 errors, 0 warnings |
| Types (NFR-12) | `npm run typecheck` (`next typegen && tsc --noEmit`) | ✅ 0 errors |
| Unit + component | `npm run test:coverage` | ✅ 2 files, 4 tests passed (projects `node` and `dom`) |
| Coverage (NFR-7 config) | same | ✅ 100% statements, lines and functions (11 statements, 7 lines). Scaffold only; not evidence for NFR-7 itself. |
| Threshold enforcement | temporary untested `src/core/__coverage_probe.ts` | ✅ the run failed (exit 1) with "lines 70% < global 75%" and "src/core/** lines 57.14% < 90%, branches 0% < 85%". Exit 0 after removing it. |
| Boundary lint (NFR-10) | temporary violation files in core, state, platform and app | ✅ 9 errors (exit 1): react/antd/features imports, `window` and `Date.now` in core; `zustand` (non-vanilla), `@/platform` and react in state; react in platform; `@/core` in app. Lint was clean after removing the files. |
| Production build | `npm run build` | ✅ Next.js 16.4.6 (Turbopack); `/` prerendered as static |
| E2E (NFR-6 setup) | `npm run e2e` (standalone, builds first) and inside `verify` | ✅ 3/3 passed: chromium 143.0, firefox 144.0, webkit build 2140 (frozen for macOS 13) |
| AGENTS.md protection | `next dev`, then compare SHA | ✅ hash unchanged (`97fa3853ec61`) after a dev server served `/` with HTTP 200 |
| Dependency tree | `npm ls --depth=0` | ✅ 28 direct packages = exactly the AGENTS.md §3 list. Required peers `vite@8.4.0` and `@testing-library/dom@10.4.2` were auto-installed transitively. |
| Audit | `npm install` | ✅ "found 0 vulnerabilities" |
| Clean checkout | Copied only committable files (`git ls-files -co --exclude-standard`, 27 files) into a scratch directory, then `npm ci` and `npm run verify` | ✅ exit 0: 513 packages added, 0 vulnerabilities; format, lint, typecheck, 4 tests, build, and 3/3 E2E passed |
| Direct deps = approved list | Script comparing `package.json` with the AGENTS.md §3 table | ✅ 28 installed, 28 approved, 0 extra, 0 missing |
| No leftover verification files | `find` for `__boundary_violation*`, `__coverage_probe*` | ✅ none |
| Generated artifacts ignored | `git status --ignored` | ✅ `.next/`, `coverage/`, `playwright-report/`, `test-results/`, `node_modules/`, `next-env.d.ts`, `tsconfig.tsbuildinfo` and `.claude/settings.local.json` are all ignored |

**Acceptance criteria → evidence**
| Criterion | Evidence |
|---|---|
| `npm run verify` passes on a clean checkout | "Clean checkout" row ✅ |
| The boundary lint rule is demonstrated (the violation fails, the revert passes) | "Boundary lint" row ✅ |
| No dependency outside AGENTS.md §3 | "Direct deps = approved list" and "Dependency tree" rows ✅ |

**Failures encountered and resolutions**
| Issue | Resolution |
|---|---|
| System Node v20.6.1 is below the engine requirements of Next 16 (≥ 20.9), Vitest 5 (≥ 22.12), jsdom 31 (≥ 22.22), jest-dom 8 (≥ 22) and ESLint 9.39 (≥ 20.9) | Used the existing nvm Node 24.22.3 LTS for this project only (`.nvmrc`). The global default is unchanged. |
| `typescript@7.0.2` (latest) is incompatible with `typescript-eslint` (< 6.1) | Pinned `typescript@6.0.3` |
| `eslint@10` (latest) is outside the peer ranges of the `eslint-config-next` plugins | Pinned `eslint@9.39.5`. npm reports 9.x as no longer supported, which is a known risk (ADR-011). |
| `@playwright/test@1.65.1` (latest): "Playwright does not support chromium/firefox/webkit on mac13-arm64" | Checked older `playwright-core` packages. 1.57.0 is the newest with builds for all three browsers on mac13-arm64; pinned it. |
| The scaffold's `create-next-app` writes its own `AGENTS.md`, and `next dev` injects a managed block into AGENTS.md | Discarded the scaffold's file; set `agentRules: false`; verified the hash is unchanged |
| npm 11 skipped the `fsevents` install script (approval-gated install scripts) | No action. `fsevents` is an optional macOS file-watch accelerator, and dev, build and tests work without it. |

**Review checkpoint:** a human approves the scaffold and dependency tree. Commit only with explicit approval.

---

## P2 — Core model and component registry
**Goal:** A pure, fully tested domain model.
**Delivers:** FR-1, FR-4, FR-5, FR-6, FR-7, FR-8, FR-9, FR-10 (logic only), NFR-7, NFR-10. **SPEC:** §3, §4.1, §4.3, §4.4, §11.3.

**Approved clarifications (human, 2026-12-02)**
| ID | Decision | Docs |
|---|---|---|
| D1 | `toHtml` is left out of `ComponentDefinition` until P8; no stub, no optional member | SPEC §4.1; PLAN P8 |
| D2 | `resolveDrop` moves to P6; P2 builds only `canPlace` | SPEC §8.3; PLAN P6 |
| D3 | `addNode` and `duplicateNode` return `Result<{ document, nodeId }, OperationError>` | SPEC §3.4 |
| D4 | A leaf at the root is valid only in a document with no Sections. A Section and the leaf are then created atomically, and the leaf's ID is returned. Otherwise the result is `INVALID_PLACEMENT`. | SPEC §3.4, §13 E4 |

**Tasks** (test-first: each module's tests were written and seen failing before its implementation)
- [x] `core/style/cssValues.ts`: the single table of length specs, font stacks and enums, plus serializers per value kind (each returns `string | null`).
- [x] Zod schemas and inferred types: `model/primitives.ts` (Length per spec, Color, Spacing, TextStyle, BoxStyle) and `model/schema.ts` (5 node types, union, PageSettings, PageDocument). Text limits live in `model/limits.ts`.
- [x] Injectable `IdGenerator` and `Clock` interfaces (`core/ids.ts`; interfaces only).
- [x] Component definitions in `core/components/<type>/definition.ts`: `propsSchema`, `createDefaultProps`, `fields`, `toStyle`. Shared style fields are in `components/styleFields.ts`. No `toHtml` (D1).
- [x] `core/registry.ts`: exhaustive `Registry` type, so a missing type is a compile error.
- [x] `style/styleMapping.ts` (the shared props → CSS mapping) and `style/propsToStyle.ts` (node dispatch).
- [x] `model/invariants.ts`: `checkInvariants` with codes for I1–I6.
- [x] `model/placement.ts`: `canPlace`. `resolveDrop` was moved to P6 (D2).
- [x] `model/operations.ts`: `addNode` (with the atomic auto-Section, D4), `removeNode`, `duplicateNode`, `moveNode`, `updateNodeProps`, `updatePageSettings`. All return `Result`, add and duplicate return `{ document, nodeId }` (D3), and no-ops return the same reference.
  - Supporting modules: `model/queries.ts`, `model/equality.ts`, `model/errors.ts`, `model/factory.ts`.
- [x] Seeded randomized sequences (`operations.property.test.ts`): 200 seeds × 60 steps, using a mulberry32 PRNG fixture (no new dependency).

**Acceptance criteria**
- Every operation and invariant is covered.
- Invalid patches are rejected without changing anything.
- `src/core/**` meets the NFR-7 thresholds.
- No React, AntD or DOM imports (lint passes).

**Verification:** `npm run test:coverage`, `npm run lint`, `npm run typecheck`

**Evidence** (2026-12-02; macOS 13.5 arm64; Node 24.22.3)
| Check | Command | Result |
|---|---|---|
| Full regression (final, after review fixes) | `npm run verify`, complete unfiltered output | ✅ **exit code 0** (captured as `VERIFY_EXIT_CODE=0`): format:check, lint, typecheck, test:coverage, build and E2E (3/3 browsers) all passed |
| Unit tests | `npm run test:coverage` | ✅ 15 files, **318** tests passed (295 at first completion, plus 23 review-verification tests) |
| `src/core` coverage (NFR-7: ≥ 90% lines, ≥ 85% branches) | computed from `coverage/coverage-summary.json`, 23 core files | ✅ lines **100%** (307/307), branches **98.67%** (222/225), statements 99.45% (361/363), functions 100% (96/96) |
| Overall coverage (NFR-7: ≥ 75% lines) | same run | ✅ lines 100% (310/310), branches 98.66% (222/225) |
| Whitespace | `git diff --check` (tracked files) plus the same check on untracked files | ✅ exit 0; no trailing whitespace, conflict markers or missing final newlines |
| Lint and boundaries (NFR-10, NFR-12) | `npm run lint` | ✅ 0 errors, 0 warnings. Core layer rules apply to all new files: no React, AntD, zustand, DOM globals or `Date.now`. |
| Types (NFR-12) | `npm run typecheck` | ✅ 0 errors |
| Formatting | `npm run format:check` | ✅ clean |
| Scope check | grep `src/` for `toHtml`, `safeUrl`, `resolveDrop`, `localStorage`, `zustand`, `schemaVersion`, `applyEdit`, `undo` (non-test files) | ✅ only a doc comment about D1; no P3+ work |

Uncovered branches: 4 defensive branches. Three are in `operations.ts`: an internal guard that throws if a parent isn't a Section, and skipping a missing child or orphan, which only occurs in invariant-violating documents. The fourth is in `queries.ts`: skipping a non-section root.

**Acceptance criteria → evidence**
| Criterion | Evidence |
|---|---|
| Every operation and invariant is covered | `operations.test.ts`: success, error and no-op cases for all 6 operations. `invariants.test.ts`: one isolated test per violation code (I1–I6, 10 codes). Plus the randomized suite, which asserts every operation both succeeded and failed at least once and that the D4 path ran. |
| Invalid patches are rejected without changing anything | `updateNodeProps` / `updatePageSettings` tests cover invalid values, unknown keys, required fields cleared, wrong types, cross-type props, arrays, non-objects and prototype-pollution keys. All inputs are deep-frozen; the randomized suite compares the serialized input before and after every step. |
| `src/core/**` meets the NFR-7 thresholds | 100% lines and 98.22% branches (above) |
| No React, AntD or DOM imports (lint passes) | Lint clean with the P1 boundary rules |

**SPEC §13 edge cases covered in P2:**
- E3: deleting the last Section
- E4: auto-Section (D4)
- E5: invalid drops at the operation level
- E6: same-position move is a no-op
- E21: duplicating a 50-child Section

**Implementation decisions**: all **approved by the human on 2026-12-02**, with clarifications:
- I-1: SPEC §3.1 updated, including the P4 import implications.
- I-2: dangerous keys verified at every supported depth.
- I-3: registry consistency tests kept.
- I-4: throwing is only for broken generator contracts; the atomicity is verified; store handling moves to P3.
- I-5: the contrast result is recorded without claiming application compliance.

| ID | Decision | Rationale |
|---|---|---|
| I-1 | `NodeIdSchema` is restricted to `^[A-Za-z0-9_-]{1,128}$`, and the names `__proto__`, `constructor` and `prototype` are rejected | SPEC §3.1 only said `string`. IDs come from UUIDs, but imported documents could carry arbitrary keys. The restriction prevents prototype-pollution and key-collision bugs, and keeps IDs safe as attribute values. `getNode` uses own-property lookup only. |
| I-2 | `updateNodeProps` / `updatePageSettings` reject the patch keys `__proto__`, `constructor` and `prototype` | Patches will come from UI and imported data; merging such keys could pollute prototypes |
| I-3 | Length fields in `PropertyField` reference a spec name (`spec: 'fontSize'`) instead of inline units/min/max (SPEC §4.1 example) | One source for ranges (`LENGTH_SPECS`); the registry test proves the metadata and the schema agree |
| I-4 | A colliding or malformed ID from the `IdGenerator` throws instead of returning an error | It's a programmer or environment error (AGENTS.md §6). It is tested. |
| I-5 | Defaults: Heading h2 "Heading"; Text "Text", line height 1.5; Button white on `#0958d9`; Image 100% width; Section column, 16px gap, 24px padding; page title "Untitled page", lang `en` | From the approved P2 plan. **Button contrast:** a hand calculation with the WCAG 2.x relative-luminance formula gives about 6.2:1 for `#ffffff` on `#0958d9`, above the 4.5:1 AA threshold for normal text. This covers **only that one default colour pair**: it was not tool-verified and is **not** evidence of application accessibility compliance. NFR-4 stays "not yet verified" until the axe checks in P10, and P9's `contrast.ts` will verify the pair by test. |

**Process deviation (recorded at the human's request):** I-1 (the node ID restriction) was implemented and tested **before** explicit approval. It was flagged afterwards rather than raised first. It has since been approved. **Rule from now on:** any change that adds or alters a requirement, schema constraint or documented behavior must be raised and approved **before** it is implemented (AGENTS.md §8 items 3–4), even when it looks like obvious hardening found mid-task.

**Final review (2026-12-02)**
| Item | Result |
|---|---|
| Dangerous keys at every supported path depth (I-2) | ✅ 12 cases (3 keys × depths props, `style`, `style.padding`, `style.padding.top`) give `INVALID_PROPS` with a `Forbidden key` issue at the full path; the document is unchanged and `Object.prototype` is not polluted. Page settings (a flat object) are tested at the top level for all 3 keys. **Mutation check:** with the guard removed, 17 tests failed; with the original restored, all passed. |
| Generator failures are atomic (I-4) | ✅ Colliding, malformed and reserved IDs on `addNode`; failures partway through a Section duplicate (2nd ID, and a repeated already-drawn ID); the D4 path's leaf colliding with its section. Each throws and the input's serialization is unchanged. User-facing failures were confirmed to return `Result` errors and not throw. |
| D1: no `toHtml` | ✅ `ComponentDefinition` has no `toHtml` member; the only mention is the D1 doc comment |
| D2: no `resolveDrop` | ✅ not present in `src/`; `canPlace` is the only placement rule |
| D3: created ID returned | ✅ `addNode` / `duplicateNode` return `Result<{ document, nodeId }, OperationError>`; tested |
| D4: atomic auto-Section | ✅ the leaf's ID is returned; there are exactly 2 nodes; non-empty or non-zero-index root leaf placements are rejected; the randomized suite exercised the path |
| Scope | ✅ no store, history, persistence, export, `safeUrl`, `resolveDrop`, UI or P3+ code in `src/` |
| Boundaries | ✅ every new file is in `src/core/` and imports only `zod` and core modules (lint-enforced) |
| Dependencies | ✅ `package.json` and `package-lock.json` unchanged since `fb82876` (`git diff --quiet`) |
| Temporary files | ✅ none in the repo. The mutation-check backup was kept in the scratchpad and deleted. `coverage/` and other generated output are git-ignored. |

**Uncovered branches (4), reviewed; no tests added only to reach 100%:**
| Location | Branch | Why it stays uncovered |
|---|---|---|
| `operations.ts` `withList` | throw when the parent isn't a Section | Unreachable through the public API: insertions follow `canPlace` (a Section parent is required) and removals follow `locate` (only returns Section parents). It's an internal assertion. |
| `operations.ts` `duplicateNode` | skipping a child ID missing from `nodes` | Only possible in a document breaking invariant I2. Valid documents are guaranteed by the P4 validation pipeline. |
| `queries.ts` `locate` | skipping a root entry that isn't a Section | Only possible in a document breaking invariant I1 |
| `operations.ts` `isPlainObject` | `proto === null` arm | **Now covered.** It's a real supported input (null-prototype patch objects), not an invariant-violation path, so it got a behavioral test as part of the I-2 verification. |

The other three only run on documents that break the structural rules. Testing them would mean asserting behavior on inputs that the operations' preconditions exclude, which is the artificial coverage the human ruled out.

**Review checkpoint:** required.

---

## P3 — Store and undo/redo history
**Goal:** A Zustand store with the exact history semantics from SPEC §6.2.
**Delivers:** FR-11, FR-19 (reset semantics), groundwork for NFR-2. **SPEC:** §5, §6.

**Approved decisions (human, 2026-12-02)**
| ID | Decision | Docs |
|---|---|---|
| P3-D1 | P3 builds the `history`, `selection` and `ui` slices. `persistence` moves to P4 and `inspector` to P9, each with its own "never records history" tests. | SPEC §5.1; PLAN P4, P9 |
| P3-D2 | If the ID generator breaks its contract inside `applyEdit`, the exception is rethrown with all state unchanged, and tests prove it. User-facing failures are returned as `Result` errors. | SPEC §5.2 |
| P3-D3 | A self-cancelling coalesced burst removes only its own history entry and resets coalescing; other entries are kept | SPEC §6.1, §6.2 |
| P3-D4 | `createEditorStore` takes `ids`, `clock` and `assertInvariants` as required options. The production implementations come in P5. | SPEC §5.2; PLAN P5 |

**Tasks** (test-first)
- [x] `core/history/history.ts`: `record`, `undo`, `redo`, `breakCoalescing`; 500 ms sliding window; limit 100; no-op detection; self-cancelling burst (P3-D3).
- [x] `core/model/selection.ts`: pure `repairSelection` (next sibling → previous sibling → parent Section → null).
- [x] `state/editorStore.ts` (vanilla store): slices `history`, `selection` and `ui` (P3-D1); injected `ids`, `clock` and `assertInvariants` (P3-D4).
- [x] `applyEdit`, plus the replace actions `loadDocument`, `importDocument`, `resetDocument` (these clear history).
- [x] Selection repair after edits, undo and redo; created nodes are selected after add and duplicate.
- [x] Dev-only invariant assertion after each edit and each replace, applied before any state change (injected `assertInvariants`).
- [x] **Integration consideration from P2 (I-4), decided as P3-D2:** `applyEdit` rethrows generator-contract exceptions with all state unchanged, and returns user-facing `Result` errors without throwing.
- [x] **One test per SPEC §6.2 row**, plus E17 and E18 from SPEC §13 (also E1 and E2).
- [x] Seeded model-based randomized suite (`state/editorStore.property.test.ts`).

**Acceptance criteria**
- All §6.2 rows are tested and passing.
- Coalescing is verified with fake timers.
- The 101st edit drops the oldest entry.
- Selection and UI actions never create history entries. Autosave (P4) and inspector (P9) actions are verified in those phases (P3-D1).

**Verification:** `npm run test:coverage`, `npm run lint`, `npm run typecheck`

**Evidence** (2026-12-02; macOS 13.5 arm64; Node 24.22.3)
| Check | Command | Result |
|---|---|---|
| Full regression | `npm run verify`, complete unfiltered output | ✅ **exit code 0** (`VERIFY_EXIT_CODE=0`): format:check, lint, typecheck, test:coverage, build and E2E (3/3 browsers) all passed |
| Tests | `npm run test:coverage` | ✅ 19 files, **391** tests (P2 baseline: 318 in 15 files; +73: history 19, selection 10, store 43, store randomized 1) |
| `src/core` coverage (NFR-7) | from `coverage/coverage-summary.json` | ✅ lines **100%** (337/337), branches **98.86%** (260/263); 25 files |
| `src/state` coverage | same | ✅ lines **100%** (51/51), branches **100%** (32/32) |
| New modules | same | ✅ `history.ts`, `selection.ts` and `editorStore.ts`: 100% lines and 100% branches each |
| Overall | same | ✅ lines 100% (391/391), branches 98.98% (292/295) |
| Lint and types (NFR-10, NFR-12) | `npm run lint`, `npm run typecheck` | ✅ 0 errors, 0 warnings |
| Whitespace | `git diff --check`, plus the same check on untracked files | ✅ exit 0; no trailing whitespace, conflict markers or missing final newlines |
| Dependencies | `git diff --quiet HEAD -- package.json package-lock.json` | ✅ unchanged |
| Boundaries | grep for React, AntD, Next, non-vanilla zustand, DOM or platform globals in non-test `src/core` and `src/state` | ✅ only comment text matched. `state/` imports only `@/core/*` and `zustand/vanilla`; lint enforces it. |
| Scope | grep for persistence, inspector slice, `safeUrl`, `toHtml`, `resolveDrop`, `randomUUID` in the new source | ✅ none. The only match is `ui.inspectorOpen`, the SPEC §5.1 panel flag in the approved `ui` slice. |

**Randomized model-based suite** (40 seeds × 400 steps, against an independent timeline-and-cursor oracle, comparing every snapshot by reference). Counts from one instrumented run, with the print removed afterwards:
- edits: 5,311 pushed, 99 merged, **301 self-cancelled bursts**
- **127 steps at the 100-entry limit**
- undo 1,651, redo 198
- 181 replacements (import, load or reset)
- 3,462 failed edits, each with no state change

Every behaviour is also guarded by an exercised-at-least-once assertion.

**Mutation checks** (each mutant applied, tested, then reverted from a scratchpad backup):
| Mutant | Tests failing |
|---|---|
| Coalescing boundary `<=` changed to `<` | 4 |
| Self-cancel disabled | 3 |
| History limit removed | 3 |
| Store no-op guard removed | 1 |
| `select` no longer breaks coalescing | 2 |

After restoring, 63/63 pass.

**Acceptance criteria → evidence**
| Criterion | Evidence |
|---|---|
| All §6.2 rows are tested and passing | `editorStore.test.ts` has a describe block per row: recorded edits (6 operation kinds), coalescing, coalescing breaks (blur/`breakCoalescing`, selection, structural operation, undo/redo), drag and drop, selection, UI, load, import, reset, self-cancelling burst, failed/no-op/throwing edits, history limit and redo clearing. All pass. |
| Coalescing is verified with fake timers | `vi.useFakeTimers()` with the injected clock reading `Date.now()`: a merge at exactly 500 ms, a new entry at 501 ms, and the sliding window. `history.test.ts` checks the same boundary with explicit timestamps. |
| The 101st edit drops the oldest entry | Store test: after 101 edits `past.length === 100`, 100 undos reach the document after edit 1 (not the initial one), and a 101st undo does nothing. `history.test.ts` checks the same. |
| Selection and UI actions never create history entries | Store tests: the history object stays identical after select, deselect, `setBreakpoint`, `setMode` and `toggleInspector` |

**History and selection edge cases verified**
- E1 (delete selected), E2 (undo restores at the original index, redo removes again), E17 (two fields give two entries), E18 (101st edit).
- A self-cancelling burst keeps an unrelated earlier entry.
- A failed edit doesn't break an active burst.
- A broken ID generator and a dev invariant violation are both rethrown, with state identical and no subscriber notification.
- No-op edits cause no `setState` (subscriber not called).
- Created nodes are selected; in an empty document the leaf, not the auto-created Section, is selected.
- Selection is repaired after undoing an add; unknown and repeated `select` calls are ignored.
- Replace actions clear history, selection and coalescing; invalid replacement documents are rejected without changing state.

**Uncovered branches:** none in P3 code. The 3 remaining uncovered branches are the P2 defensive branches in `operations.ts` and `queries.ts`. They were reviewed and approved in P2 and are unchanged.

**Implementation notes (inside the approved plan; no new requirements)**
- `History<T>` is generic over the snapshot type, so its tests use plain objects. The store uses `History<PageDocument>`.
- `applyEdit` tells a `Created` result apart from a `PageDocument` by own `document` and `nodeId` keys. A `PageDocument` never has those keys (strict schema).
- `select` ignores unknown IDs and re-selecting the same node: no state change, no coalescing break. This matches the approved plan.

**Test classification:**
- `history.test.ts`, `selection.test.ts` and `editorStore.test.ts` are test-first implementation cycles: tests were written first and seen failing with "Cannot find module" before the implementation existed.
- `editorStore.property.test.ts` is **supplemental model-based verification**, written *after* the store implementation. It is **not** a test-first cycle and had no red phase. Its fault-detection ability is shown indirectly: it exercised every behaviour class at least once (guard assertions), and the mutation checks above caught every mutant across the P3 suites.

**Final closing verification (2026-12-02, after human review)**
| Item | Result |
|---|---|
| P3-D1 implemented as approved | ✅ `EditorState` data keys are only `history`, `selection` and `ui`. No persistence or inspector slice, types or actions (grep). |
| P3-D2 implemented as approved | ✅ `applyEdit` calls the operation before any `set`, and the dev assertion runs before `commit`. There are no `try`/`catch` statements in `editorStore.ts`, `history.ts` or `selection.ts`, so exceptions propagate. User-facing failures return `Result` (tests "a failed Result…" and "invalid placement…"). |
| P3-D3 implemented as approved | ✅ The only self-cancel branch is in `record`'s merge path. It pops `past`'s top entry, restores that reference and resets `coalesce`. Tests prove an unrelated earlier entry is kept and that ordinary non-merged edits are unaffected. |
| P3-D4 implemented as approved | ✅ `EditorStoreOptions` requires `ids`, `clock`, `assertInvariants` and `initialDocument`, with no defaults. There are no `randomUUID`, `Date.now`, `process.env` or `NODE_ENV` reads in the store. |
| Test correction 1 (`selection.test.ts`) | ✅ Supported by **SPEC §5.2**: "Selection repair … falls back to next sibling → previous sibling → parent Section → null". With the leaf's siblings and parent all gone, the spec gives `null`. The original expectation (the deleted parent's sibling `s3`) went beyond the spec. **Not weakened:** it still asserts an exact value, and the parent-Section fallback keeps its own passing test ("falls back to the parent section when no sibling remains"). |
| Test correction 2 (`editorStore.test.ts`) | ✅ Supported by **SPEC §6.2**, "Coalescing break" row: "Field blur, **selection change**, …". The test called `select()` mid-burst and so contradicted the spec. Moving `select()` before the burst keeps the test's purpose (a failed edit doesn't break a burst). **Not weakened:** "selection breaks coalescing" is asserted positively in its own test (row "coalescing breaks › selection change"). |
| Failed, no-op and throwing edits | ✅ 5 tests assert `store.getState()` identity before and after, plus a subscriber spy with zero calls: invalid props, invalid placement, no-op, broken ID generator, dev invariant violation |
| Self-cancelling bursts | ✅ `history.test.ts` (3 tests) and the store row test: the unrelated entry is kept and only the burst's entry is removed. The oracle suite has 301 occurrences. |
| Undo/redo selection | ✅ Kept if the node exists, repaired if it's gone; E1 and E2; checked after every one of 16,000 randomized steps |
| 500 ms boundary and 100-step limit | ✅ Fake timers: 500 ms merges, 501 ms doesn't; sliding window. 101st edit: `past.length === 100`, the oldest reachable state is after edit 1, and a further undo does nothing. |
| Temporary changes restored | ✅ No `MUTANT`, `SEEN_COUNTS`, `console.log`/`warn` or `if (false)` markers in `src/`. The P3 scratchpad backups (`mut.bak`, `prop.bak`) were deleted. No `*.bak`, `*.orig`, `*.tmp`, `*.log`, `*.rej`, `*~` or `.DS_Store` in the repo. Generated output (`coverage/`, `.next/`, `playwright-report/`, `test-results/`, `tsconfig.tsbuildinfo`, `next-env.d.ts`) is git-ignored. The scratchpad files from P1/P2 sit outside the repository. |
| Quality gates (exit codes) | ✅ `npm run test:coverage` **0** · `npm run lint` **0** · `npm run typecheck` **0** · `npm run verify` **0** (full unfiltered output reviewed) · `git diff --check` **0** |
| Dependencies | ✅ `git diff --quiet fae51d8 -- package.json package-lock.json`: exit **0** (unchanged) |
| Results | ✅ 391 tests in 19 files. `src/core`: lines 100% (337/337), branches 98.86% (260/263). `src/state`: lines 100% (51/51), branches 100% (32/32). Overall: lines 100%, branches 98.98% (292/295). |

**Remaining limitations**
- Coalescing merges by comparing `now - coalesce.at ≤ 500` from the injected clock, exactly as SPEC §6.1 says. If the clock moved backwards (e.g. a system clock change), the elapsed time would be negative and still merge. This was observed, not changed. It is harmless within one burst, and no requirement covers it.
- Store behaviour is verified only at the state level. UI integration (P5), drag lifecycle (P6), persistence-slice and inspector-slice history isolation (P4, P9) and NFR-2 latency (P10) are still to be verified in their phases.
- `applyEdit` trusts its `operation` closure to be a pure core operation. Misuse is caught only by the dev-only invariant assertion; `assertInvariants` is off in production.

**Review checkpoint:** required.

---

## P4 — Persistence, validation pipeline, JSON import/export
**Goal:** Safe load, save, import and export logic with no possible data loss.
**Delivers:** FR-15 – FR-18 (logic), NFR-9. **SPEC:** §9.

**Approved decisions (human, 2026-12-02)**
| ID | Decision | Docs |
|---|---|---|
| P4-D1 | Migrations are proven by a test-only hypothetical v2 configuration. Production schema version stays 1, and the envelope keeps `schemaVersion ≥ 1`. | SPEC §9.2, §9.3 |
| P4-D2 | `StorageAdapter.keys()` is added | SPEC §9.1 |
| P4-D3 | The persistence slice gains `notice: PersistenceNotice \| null`, with a defined lifecycle | SPEC §5.1, §9.4 |
| P4-D4 | `PersistenceError` is a discriminated union of plain objects returned in `Result`, not error classes | SPEC §9.1 |
| P4-D5 | Data that could not be loaded is never overwritten, migrated or removed automatically. Only the explicit, consented "Discard stored data" and "Reset storage" actions may remove the primary key. | SPEC §9.4 |
| P4-D6 | Backups are never deleted automatically. "3" is a reported threshold; removal is only by explicit user action. | SPEC §9.1 |
| P4-D7 | An existing byte-identical backup is reused, so repeated recoveries don't pile up duplicates | SPEC §9.1 |
| M1 | Import limit is 2 MB measured in UTF-8 bytes, with a `File.size` pre-check. Startup loads have no limit (a known limitation). | SPEC §9.3 |
| M2 | The envelope is non-strict; the document is strict | SPEC §9.2 |
| M3 | Export filenames use UTC timestamps and a filesystem-safe slug | SPEC §9.7 |
| M4 | Duplicate raw JSON keys are not detected (a known `JSON.parse` limitation). Duplicate node IDs and every invariant violation are still rejected. | SPEC §9.3 |
| M5 | Error messages name the offending ID or path, with bounded, plain-text-safe previews | SPEC §9.1, §9.3 |

**Human clarifications (2026-12-02)**, all reflected in SPEC §9:
- A backup is written and verified before anything proceeds, keys are never overwritten (suffix on collision), and only app-owned keys are used.
- Enumeration and removal failures are handled safely.
- Failed imports leave the document, history, selection and persisted data unchanged.
- No stale autosave can overwrite a loaded, imported or reset document.
- Persistence-only updates never save and never create history.

**Tasks** (test-first)
- [x] `StorageAdapter` interface with `keys()` (P4-D2); `MemoryStorageAdapter` (core); `LocalStorageAdapter` (platform) with error classification.
- [x] Envelope schema; the `PersistenceError` discriminated union (P4-D4).
- [x] `loadDocumentFromText`, implementing steps 1–7 in order.
- [x] Migration configuration. Prove it with a **test-only** hypothetical v2 configuration and a v1 → v2 migration (P4-D1).
- [x] Startup and recovery decision logic (SPEC §9.4), including the backup-failure branch and the rule never to overwrite the primary key.
- [x] Autosave controller: debounce 800 ms, status transitions, quota handling (no retry loop), pause conditions.
- [x] Store `persistence` slice (SPEC §5.1; moved here by P3-D1), with tests that its actions never create history entries.
- [x] Multi-tab detection logic (`storage` event subscription in platform).
- [x] JSON export serialization and filename; file reading with a 2 MB limit (platform).
- [x] Tests for every pipeline failure path and every row of SPEC §9.4.
- [x] Node ID rules on import (SPEC §3.1, approved I-1): fixtures with invalid-character, over-length and reserved IDs (`__proto__`, `constructor`, `prototype`) in record keys, `id`, `rootIds` and `children` are rejected with a message naming the ID. No automatic ID rewriting.

**Acceptance criteria**
- Each failure produces its specific error.
- Future versions never touch storage.
- A failed backup leaves the primary key byte-identical.
- Valid round-trip: export → import gives a deep-equal document.

**Verification:** `npm run test:coverage`, `npm run lint`, `npm run typecheck`

**Evidence** (final run 2026-12-07, after the recovery and the approved M10 regression-test task; macOS 13.5 arm64; Node 24.22.3)
| Check | Command | Result |
|---|---|---|
| Tests | `npm run test:coverage` | ✅ **exit 0**. 29 files, **638** tests (P3 baseline: 391 in 19 files; +247 in P4, including 6 M10 regression tests). |
| Lint | `npm run lint` | ✅ **exit 0**; 0 errors, 0 warnings (layer boundaries enforced on all new `core/persistence`, `state` and `platform` files) |
| Types | `npm run typecheck` | ✅ **exit 0** |
| Full regression | `npm run verify` | ✅ **exit 0**: format:check, lint, typecheck, test:coverage (638/638), build, and E2E 3/3 (chromium, webkit, firefox) |
| Whitespace | `git diff --check`, plus the same check on every untracked file (trailing whitespace, conflict markers, final newline) | ✅ `git diff --check` exit 0; untracked check found nothing |
| Dependencies | `git diff --quiet f88609b -- package.json package-lock.json` | ✅ exit 0 (unchanged) |
| Coverage thresholds | `git diff --quiet f88609b -- vitest.config.mts` | ✅ exit 0 (unchanged: 75% lines overall; `src/core/**` 90% lines, 85% branches) |
| Hygiene | grep for mutation/debug markers, coverage-ignore comments, `.only`/`.skip`; stray `*.bak`/`*.orig`/`*.tmp`/`*.rej`; git worktrees | ✅ none; only the main worktree |

**Coverage** (`coverage/coverage-summary.json`)
| Layer | Lines | Branches |
|---|---|---|
| `src/core` (NFR-7: ≥ 90% lines, ≥ 85% branches) | **100%** (519/519) | **99.00%** (395/399) |
| `src/core/persistence` | 100% (182/182) | 99.26% (135/136) |
| `src/state` | 100% (138/138) | 98.61% (71/72) |
| `src/platform` | 100% (34/34) | 95.24% (20/21) |
| Overall (NFR-7: ≥ 75% lines) | 100% (694/694) | 98.78% (486/492) |

**Acceptance criteria → evidence**
| Criterion | Evidence |
|---|---|
| Each failure produces its specific error | `pipeline.test.ts` has one group per SPEC §9.3 step: `parse`, `tooLarge`, `envelope`, `unsupportedVersion`, `migration` (including multi-step chain failures), `schema` (types, props, IDs, dangerous keys, non-object `nodes` and document) and `invariant` (I1–I5 codes). Storage, `notFound` and `fileRead` errors are tested in `startup`, the controller and `platform`. |
| Future versions never touch storage | `startup.test.ts`: storage log empty and value byte-identical. Controller: edits, `flush()` and import never write. Mutants M04 and M05 were cleanly detected. |
| A failed backup leaves the primary key byte-identical | Tested for write failure, verification mismatch, read-back failure, probe failure and every-key-occupied, and in the controller after later edits. Mutant M06 was cleanly detected. |
| Valid round-trip: export → import gives a deep-equal document | `pipeline.test.ts` and `persistenceController.test.ts` (`exportJson` → `loadDocumentFromText`, `deepEqual`) |
| Human clarifications | Exact UTF-8 limit, one byte over, and multibyte (M1; M02 and M03 detected). Non-strict envelope and strict document (M2). UTC, filesystem-safe filenames (M3). Duplicate raw keys documented by a test (M4). Bounded previews with control and bidi characters escaped (M5). Backup never overwritten, app-owned keys only, enumeration and removal failures handled (M07, M08 detected). Failed imports leave document, history, selection and storage unchanged (state identity and subscriber checks). No stale saves (M09 detected). Persistence-only updates never save or create history (M10 cleanly detected by the dedicated regression tests). Consent-only destructive actions (M12 detected). |

**M10 regression test** (approved task, 2026-12-07; test-only, no production change)
- **The gap:** removing the document-change guard used to crash the controller suite (heap exhausted after ~61 s) instead of failing a test.
- **Root cause, diagnosed in an isolated copy:**
  - Without the guard, `scheduleSave()` re-enters itself through its own nested `setPersistence({ status: 'dirty' })` and leaks one timer per cycle.
  - Each save then schedules more saves, so pending timers double during long `advanceTimersByTime` calls.
  - Running each test alone pointed to the tests that advance 10 s *before* their first assertion. Bisecting by `describe` block found the last path, "no stale saves".
- **Test-only changes** in `persistenceController.test.ts`. They add assertions and remove or relax none:
  1. **New dedicated group** "M10 regression: persistence-only updates never schedule an autosave" (6 tests, no time advanced). A status, error, notice, selection or UI update must leave `vi.getTimerCount() === 0`, no `dirty` status and no write. A completed save must not schedule a follow-up save from its own status updates.
  2. **Shared-helper invariant:** the `setup()` helper wraps `start()` to assert that *startup never schedules an autosave* (SPEC §9.5: loaded → saved without writing; blank or recovered → waits for an edit; disabled → paused).
  3. **Shared-helper invariant:** a store listener, subscribed before the controller, asserts that *at most one autosave is ever pending* (the controller keeps a single debounce timer). Because it runs first on every update, it stops a timer leak at its first appearance, even inside `advanceTimersByTime`.
  4. **Two existing tests** gain a "no autosave scheduled" assertion before their 10 s advance: "persistence-only, selection and UI updates never trigger a save" and "start() cancels a pending save before loading".
- **GREEN with the original implementation:** controller file 51/51; full suite 638/638.
- **RED with M10, in an isolated copy** (512 MB heap, 90 s wall-clock limit):
  - exit code 1, **no crash, no heap exhaustion, no unhandled errors**
  - **33 failed | 18 passed (51)** in **325 ms**
  - all 6 dedicated regression tests fail
  - failure messages: 10× "startup must not schedule an autosave", 8× "at most one autosave may be pending", plus other assertion failures in existing tests
  - first failure, verbatim: `AssertionError: startup must not schedule an autosave: expected 2 to be +0`. The `2` is the leaked second timer.
- **Production code:** unchanged in this task. The original implementation satisfies both invariants (GREEN), so no defect was found. `scheduleSave()` re-entering itself is only reachable without the guard; it's recorded as a design note, not changed.

**Mutation testing** (12 mutants, in an **isolated copy** of the repository with `node_modules` linked; the real working tree was never modified)
- **Safeguards:**
  - a passing unmutated baseline first (291 tests)
  - a mutant was applied only if its pattern matched exactly once
  - 120 s timeout per run, killing the whole process group, with a 1 GB heap cap
  - file restored and its SHA-256 checked after every mutant, including on errors and SIGINT/SIGTERM
  - working-tree fingerprint (SHA-256 of every committable file) identical before and after: `21d5093f…` = `21d5093f…`
- **Final results by outcome** (run after the M10 regression test was added):

| Outcome | Count | Mutants (failing tests / 291) |
|---|---|---|
| Detected by clean assertion failures | **12** | M01 reserved-key scan removed (1) · M02 size `>` → `>=` (4) · M03 UTF-16 length instead of bytes (3) · M04 future-version rejection removed (14) · M05 unsupported version backed up (8) · M06 backup verification skipped (1) · M07 collision probe removed (4) · M08 identical-backup reuse removed (1) · M09 load doesn't cancel pending save (1) · **M10 persistence-only updates trigger saves (33, in 4.2 s)** · M11 autosave ignores paused state (4) · M12 discard without consent (1) |
| Crash | 0 | — |
| Timeout | 0 | — |
| Survived | 0 | — |
| Invalid mutation | 0 | — |

- **History of this table:**
  - **First isolated run:** its classifier mislabelled 11 runs as "UNKNOWN (exit 1)" because its summary pattern matched Vitest's `Failed Tests` banner. The labels weren't used; the parser was fixed and everything re-run.
  - **Second run:** 11 clean detections and **1 crash (M10)**, which wasn't counted as detection.
  - **Final run:** after the M10 regression test, all 12 are detected cleanly.

**Uncovered branches (3 in P4 code), reviewed; no tests or ignore comments added just for coverage**
| Location | Branch | Why it stays uncovered |
|---|---|---|
| `core/persistence/errors.ts:85` | `char.codePointAt(0) ?? 0` fallback | The callback only receives a non-empty regex match, so `codePointAt(0)` is never `undefined`. The fallback satisfies TypeScript's `number \| undefined` return type. |
| `platform/localStorageAdapter.ts:58` | `storage.key(index)` returning `null` | Happens only if another tab shrinks storage during enumeration (a cross-tab race). jsdom can't reproduce it without a fake `Storage` that lies about `length`. The guard prevents a `null` key reaching callers. |
| `state/persistenceController.ts:62` | `save()` firing while paused | Every pause path inside the controller cancels the pending timer first (`handleExternalChange`; `start` via `replaceFromStorage`). It can only happen if another layer sets `status: 'disabled'` directly while a save is pending. The guard keeps such misuse from writing. |

The 3 P2 defensive branches (`operations.ts`, `queries.ts`) are unchanged.

**Changes to earlier-phase files (approved by the human, 2026-12-07)**
- `src/core/model/schema.ts`: `RESERVED_NODE_IDS` is now exported, with no behaviour change. The pipeline needs it because **Zod 4 silently skips a `"__proto__"` key in `z.record`**: no validation, no issue, the entry just disappears. A probe confirmed this, while `constructor` and `prototype` are reported. Approved rule I-1 therefore needs an explicit own-key scan of `document.nodes`; mutant M01 proves it is tested.
- `src/state/editorStore.property.test.ts`: the P3 randomized suite gets an explicit 30 s timeout. It takes ~2.5 s alone (2.38 s at `f88609b`, 2.48 s with P4, so no regression), but went over Vitest's 5 s default under coverage alongside the new 2 MB suites. Assertions, seeds and step counts are unchanged.

**Test corrections and removals during P4 (reviewed)**
| Change | Justification | Coverage impact |
|---|---|---|
| `pipeline.test.ts` multi-step migration: the hypothetical v2 legacy schema made loose at both levels | The fixture's inner `page` object stripped `title`/`description`, so the test's own fixture made the migrated document invalid. The code was right. | None. The test still asserts success and the exact step order. Chain failures are now asserted separately (3 new tests). |
| `persistenceController.test.ts` status sequence: record distinct consecutive statuses instead of `(state, previous)` pairs | After a nested `set` inside a listener, Zustand notifies later listeners with the *latest* state but the *outer* previous state, so one transition showed up twice | None. The same exact sequence `dirty → saving → saved` is asserted, and the 799/800 ms write timing assertions are unchanged. |
| Removed `startup.test.ts` "err() helper sanity" | Tested only `err()` from `core/result.ts`, already covered in P1 (`result.test.ts`); no persistence behaviour | None |
| Removed `persistenceController.test.ts` "default document edit helper is a document change" | Asserted only that `applyEdit` changes the document (covered extensively in P3); nothing about the controller | None |

Both removed tests were taken out during their red phase, so they never belonged to a passing suite.

The M10 regression-test changes (above) only **add** assertions. No existing assertion was removed or relaxed.

**Interruption incident (2026-12-02 → 2026-12-07)**
- **What happened:** the session ended during the first mutation run, while mutant M10 was applied **directly to the working tree**. The restore never ran, and its backup was in a session scratchpad that was later cleared.
- **Effect:** `persistenceController.ts` was left without its document-change guard (a whitespace-only line in its place). The controller suite then crashed its worker (SIGABRT after ~105 s), and the full suite reported only 587/632.
- **Detection:** the recovery review compared every mutation target against its expected original form.
- **Fix:**
  - restored the single guard line, as approved by the human and matching SPEC §9.5 and the original implementation
  - removed the stray whitespace
  - confirmed 632/632 passing
- **Prevention:** mutation testing now runs only in an isolated copy, with timeouts, automatic restore and integrity checks (see above).

**Remaining limitations**
- **No startup size limit:** stored data has no size limit at startup (only imports are limited); browsers cap localStorage themselves. (M1)
- **Duplicate raw JSON keys** aren't detected (`JSON.parse` keeps the last one). Duplicate node IDs and all invariant violations are still rejected. (M4)
- ~~M10 has no clean test.~~ **Resolved 2026-12-07** by the approved regression test (see "M10 regression test"): M10 now fails 33 tests cleanly in 4.2 s.
- **Design note, not a defect:** `scheduleSave()` isn't re-entrancy-safe on its own; it relies on the document-change guard. That reliance is now pinned by two test invariants (startup never schedules; at most one pending autosave). Making it independently re-entrancy-safe would be a production change, and isn't proposed.
- **Not wired into the UI:** P4 delivers logic, adapters and tests only. Wiring into the UI (load after mount, `storage`-event subscription, banners, confirmation dialogs, file picker, Blob download, production `ids`/`clock`) is P5.
- **Migration is only partly proven:** the machinery is proven with a test-only v2 configuration. The production config is v1 with no migrations.

**Review checkpoint:** required.

---

## P5 — Editor UI, properties, page settings, shortcuts
**Goal:** A usable editor wired to the store and persistence (drag and drop comes in P6).

**Approved decisions (human, 2026-12-07)**
| ID | Decision | Docs |
|---|---|---|
| P5-D1 | `safeUrl` (SPEC §11.5) is pulled forward into P5 as pure `src/core/export/url.ts`, test-first. It is the single implementation, used by the canvas, the URL-field warnings and later the P8 exporter. | SPEC §11.5; PLAN P8 |
| P5-D2 | Import follows SPEC §9.7: `readTextFile` → the UI pre-validates with `loadDocumentFromText(text, { maxBytes: IMPORT_MAX_BYTES })` → confirmation → `controller.importText(text)`. The P4 controller is unchanged. | SPEC §9.7 |
| P5-D3 | New E2E specs are browser-neutral and run on all three Playwright projects (`verify` unchanged). If a failure is specific to one browser: stop and ask, never skip. | — |
| P5-D4 | `EditorErrorBoundary` plus `useEditAction`: unexpected exceptions from handlers are rethrown during render and caught by the boundary. Expected `Result` errors are never thrown. | SPEC §5.2 |
| P5-D5 | Esc clarification: while a modal, dialog or AntD popup is open, Esc only closes it and never deselects. Otherwise Esc deselects "always" (SPEC §7), including from a property input, and focus moves to the canvas. | SPEC §7 |

**Defaults accepted with the plan**
- **Canvas content is non-interactive in edit mode:** Buttons have no `href`; images render only if `safeUrl(src, "image")` is non-null, otherwise a labelled placeholder.
- **Text newlines** render as `<br />` React children.
- **Colour fields** use AntD `ColorPicker` (hex).
- **Layout** is desktop-oriented.
- **Raw stored-data downloads** are saved as `.txt`.
- **US-6:** the exported-`<title>` check is P8.

**Correctness requirements (human refinements, 2026-12-07); tested in P5**
- **R1 Lifecycle (StrictMode):**
  - the store is created once; the controller is created, started and disposed per effect run
  - no reuse of a disposed controller; no duplicate listeners or timers
  - no startup writes
- **R2 Canvas a11y:**
  - no nested interactive elements (leaf select target, toolbar and section header are siblings)
  - background clicks are target-checked
  - focus management after structural actions
- **R3 Field drafts:**
  - a draft exists only while the input is invalid and is tied to the `present` document; it is discarded on any document change or selection change
  - drafts are never dispatched; coalescing is unchanged
- **R4 Shortcuts:** ignored in editable targets, during IME composition, inside AntD popups and while any modal is open.
- **R5 Error boundary:**
  - expected `Result` errors are never thrown
  - fatal fallback warns that changes after the last autosave may be lost
  - no automatic recovery writes
- **R6 Confirmations:**
  - each re-checks its precondition snapshot on OK; if anything changed, it does nothing
  - cancel changes nothing
  - P4 consent contracts are preserved
- **R7 URL safety:** strictly SPEC §11.5, in one implementation.
**Delivers:** FR-1 – FR-6 (button-based moves), FR-8 – FR-12, FR-15 – FR-19 (UI). **SPEC:** §4.2, §4.5, §5, §7, §8.5, §9.4 – §9.7.

**Tasks**
- [x] `EditorLayout` (AntD Layout): library panel, canvas, properties panel, toolbar, status bar.
- [x] Exhaustive renderers and icons records; `NodeFrame` (selection outline, node toolbar with move up/down, duplicate, delete).
- [x] Click-to-add placement rules (SPEC §8.5).
- [x] Property field controls generated from `fields`, with local validation, coalesce keys and blur → `breakCoalescing`.
- [x] Page settings form.
- [x] Toolbar: undo/redo (with disabled states), delete, duplicate, import/export JSON, reset (confirmation), save status.
- [x] `useEditorShortcuts` (SPEC §7), with editable-element and IME guards.
- [x] Persistence wiring: load after mount, autosave, recovery and unsupported-version banners, multi-tab banner.
- [x] Production store dependencies (P3-D4): a `crypto.randomUUID` `IdGenerator` and a `Date.now` `Clock` in `src/platform/` (tested), plus the `assertInvariants` flag from `NODE_ENV`, wired where the store is created. Also a UI error boundary for exceptions `applyEdit` rethrows (P3-D2).
- [x] Component tests (Testing Library) for fields, toolbar states, shortcuts and banners.
- [x] E2E: US-1, US-2, US-3, US-4 (buttons), US-5, US-6, US-8, US-9, plus an axe smoke check.

**Acceptance criteria**
- These user stories' acceptance criteria pass in the E2E suite on Chromium: US-1 (click paths), US-2, US-3, US-4 (button moves), US-5, US-6, US-8 and US-9.
- No `dangerouslySetInnerHTML`.

**Verification:** `npm run verify`, with E2E on all three Playwright projects (Chromium, Firefox, WebKit) as required by approved decision P5-D3. A failure in one browser is stopped and raised, never skipped. (Full NFR-6 cross-browser evidence remains P10.)

**Evidence** (final run 2026-12-07, after the manual-review correction below; macOS 13.5 arm64; Node 24.22.3; Playwright 1.57.0)
| Check | Command | Result |
|---|---|---|
| Full regression | `npm run verify` | ✅ **exit 0**: format:check, lint, typecheck, test:coverage (784/784), build, E2E **69/69** (23 tests × chromium, firefox, webkit; no skip, no `.only`, no retries configured) |
| Tests | `npm run test:coverage` (inside verify) | ✅ 45 files, **784** tests. Baseline 638 in 29 files at `ebe98b7`: all kept; **+146** new (core 60, platform 4, features 82 including the 1 new EditorShell test and 2 from the final review) |
| Lint | `npm run lint` (inside verify) | ✅ 0 errors, 0 warnings |
| Types | `npm run typecheck` (inside verify) | ✅ exit 0 |
| Whitespace | `git diff --check` + untracked-file check | ✅ exit 0; untracked check found nothing |
| Dependencies and thresholds | `git diff --quiet ebe98b7 -- package.json package-lock.json vitest.config.mts` | ✅ exit 0 (unchanged) |
| Forbidden patterns | grep `dangerouslySetInnerHTML`; coverage-ignore comments; `.only(`/`.skip(` in `src` and `tests` | ✅ none |
| Stability of the multi-tab E2E | `playwright test … -g "another tab" --repeat-each` | ✅ firefox 10/10; chromium + webkit 10/10 (after the `expect.poll` fix below) |

**Coverage** (`coverage/coverage-summary.json`)
| Layer | Lines | Branches |
|---|---|---|
| `src/core` (NFR-7: ≥ 90% lines, ≥ 85% branches) | **100%** (571/571) | **98.92%** (459/464) |
| `src/state` | 100% (138/138) | 98.61% (71/72) |
| `src/platform` | 100% (47/47) | 95.45% (21/22) |
| `src/features` (no layer threshold) | 95.58% (476/498) | 82.12% (271/330) |
| Overall (NFR-7: ≥ 75% lines) | 98.24% (1232/1254) | 92.56% (822/888) |

Lowest feature branch coverage: `EditorShell` (server "Loading…" branch is SSR-only), `Toolbar`, `useNodeActions` and `ImportExportButtons` at 50% (no-op guards such as "nothing selected" / "no file chosen"), `usePersistenceActions` 70%, `FieldControl` 71%. Their user paths are covered by E2E; no tests were added only for coverage.

**Placeholder replacements (the only changes to pre-P5 tests)**
| Test | Before | After | Justification |
|---|---|---|---|
| `EditorShell.test.tsx` | `main` named "Canvas" | `region` named "Canvas" (title, both sidebars unchanged) + 1 new test (blank page = one section) | The canvas is a labelled region per SPEC §10.3; the main area now contains it |
| `tests/e2e/smoke.spec.ts` | `canvas-placeholder` visible | canvas region visible with exactly one node | The P1 placeholder no longer exists |

**Acceptance criteria → evidence**
| Criterion | Evidence (E2E on all three browsers unless noted) |
|---|---|
| US-1 (click paths) | `add-select.spec.ts`: blank page → heading inside the section and selected; leaf appended to the selected section / after the selected leaf; section after the selected section |
| US-2 | `edit-properties.spec.ts`: grouped fields, text and level edits update the canvas, invalid font size → inline error and unchanged canvas |
| US-3 | `delete-duplicate-move.spec.ts`: Delete selects the next sibling; section duplicate copies children and selects the copy |
| US-4 (button moves) | leaf moves across sections; move buttons disabled at the ends |
| US-5 | `undo-redo.spec.ts`: typing burst = one undo step; delete/undo/redo via shortcuts; new edit clears redo; selection is not an undo step |
| US-6 (editing; exported `<title>` is P8) | page settings shown without a selection; invalid language rejected |
| US-8 | `persistence.spec.ts`: autosave + reload with empty history; corrupt data → banner and byte-identical backup; future version → "Autosave off" and storage untouched; two tabs → banner, "Replace my page" loads the newer version |
| US-9 | `import-export.spec.ts`: versioned export with UTC filename and deep-equal document; confirmed import clears history; invalid file → specific error, no dialog, no change |
| axe smoke (NFR-4/5 smoke) | `a11y-smoke.spec.ts`: 0 serious/critical violations, with and without a selection |
| No `dangerouslySetInnerHTML` | grep: none in `src` or `tests` |

**R1–R7 → evidence** (component tests, Vitest/jsdom)
| Req. | Tests |
|---|---|
| R1 | `EditorProvider.test.tsx` under StrictMode: zero writes after mount (10 s advanced); listeners balanced; one edit → one write; unmount → no later writes; invalid data → exactly one backup; actions disabled until the controller is ready |
| R2 | `Canvas.test.tsx`: leaf click selects only the leaf; section/canvas background clicks; toolbar actions keep the selection; Tab/Enter/Space; focus after each structural action. E2E axe: no `nested-interactive` |
| R3 | `PropertiesPanel.test.tsx`: invalid draft discarded on undo/redo/import/reset/external load and on selection change; stays discarded after an undo → redo round trip (final-review regression test); burst = one undo step even with an invalid keystroke; blur never writes |
| R4 | `useEditorShortcuts.test.tsx`: every shortcut; nothing in inputs, during IME, inside popups or with a dialog open; Esc in a dialog keeps the selection |
| R5 | `EditorErrorBoundary.test.tsx`: thrown handler error → fallback; `Result` error → no fallback; no write and no timer after the fatal error |
| R6 | `Toolbar.test.tsx`, `PersistenceBanners.test.tsx`, `useConfirm.test.tsx`: cancel changes nothing; precondition changed → nothing done + message; unchanged → exactly one call; invalid file → error without dialog |
| R7 | `core/export/url.test.ts`: SPEC §11.5 rules and the §11.6 URL corpus |

**Found and fixed during cycle 8 (E2E)**
| Finding | Kind | Fix |
|---|---|---|
| axe: `color-contrast` (serious) on our hint/status grey `#8c8c8c`, AntD's default error red `#ff4d4f` (Delete button text) and placeholder colour | Real a11y defect | Our grey → `#595959`; `ConfigProvider` tokens in `EditorShell`: `colorError #cf1322`, `colorTextPlaceholder #767676` (≥ 4.5:1) |
| axe flagged a button mid-transition (disabled → enabled colour) | Test timing | Wait until `document.getAnimations()` is empty before each scan |
| AntD Select: `getByRole('option')` matched the hidden a11y listbox, click timed out | Test locator | Click the visible option row by title |
| Firefox multi-tab: one-shot DOM read ran before React re-rendered (1 failure in the first full verify) | Test race | All 11 `childIds` checks use retrying `expect.poll`; repeat runs 10/10 per browser |
| `@axe-core/playwright@4.14.1` resolves its own `playwright-core@1.65.1`, so its `Page` type differs from `@playwright/test@1.57.0` | Type mismatch only | One documented `as unknown as` cast in the test. **No dependency change.** Accepted by the human as a test-only workaround; recorded as technical debt TD-1 under ADR-011 (reassess at P10) |

**Final self-review (2026-12-07, requested before the manual review)**
Reviewed every P5 change against PRD, SPEC, PLAN, ADRs and R1–R7, looking for scope expansion, weakened assertions, stale state, lifecycle issues, unsafe persistence, accessibility regressions and unnecessary abstractions.
| Finding | Kind | Resolution |
|---|---|---|
| **Stale draft could reappear (R3).** A draft was only *hidden* when `present` changed. History reuses snapshots by reference, so undo → redo made the draft's base document `present` again and the old invalid value and error came back. | Defect (display only: drafts are never dispatched, so no data was affected) | Regression test first (RED: field showed the stale value), then `useFieldEditor` *discards* the draft as soon as `present` differs (React's adjust-state-during-render pattern). GREEN. |
| **Move buttons missing from the properties panel.** SPEC §8.5 places move up/down in the node toolbar *and* the properties panel; only the node toolbar had them. | Gap against the approved SPEC | Test first (RED), then a "Move {Label}" button group in the panel reusing `useNodeActions` and `adjacentPlacement` (no new logic). GREEN. |
| Lint suppressions | Check | Both are `eslint-disable-next-line` for one rule on one line, each with a justification comment: `react-hooks/set-state-in-effect` (`EditorProvider.tsx`, publishing the controller the R1 lifecycle effect created) and `@next/next/no-img-element` (`renderers/index.tsx`, user URLs already passed through `safeUrl`). No file-level or blanket disables. |
| Assertions | Check | Only the two itemised placeholder replacements touch pre-P5 tests; no assertion removed or relaxed; no ignore comments, `.only` or `.skip`. |
| Persistence safety | Check | All writes go through the P4 controller. Consent actions re-check their precondition snapshot (R6). The fatal-error path disposes without writing (R5). Startup never writes (R1). No change to `src/core/persistence` or `src/state`. |
| Scope | Check | No P6 (drag and drop), P7 (preview) or P8 (HTML export) code; `safeUrl` is the approved P5-D1 pull-forward. Additions beyond the task list are listed under "Recorded additions". |
| `safeUrl` and relative URLs containing whitespace before a colon (e.g. `#intro to: x`) | Observation | Rejected, because SPEC §11.5 step 1 (whitespace in the scheme) runs before step 2 (relative URLs). This follows the SPEC order literally and fails safe; recorded as a limitation, not changed without approval. |

**Recorded additions (within the approved plan)**
- Backup-management UI (list, download, delete with confirmation) in the recovered banner, fulfilling P4-D6's "removal only by explicit user action".
- `vitest.setup.ts`: a `ResizeObserver` stub for jsdom (test infrastructure, next to the existing `matchMedia` stub), and the antd-warning guard (manual-review correction, below).
- `useEditorClock` exported from `EditorProvider` (export filenames use the injected clock).
- Two line-scoped, justified lint suppressions: `react-hooks/set-state-in-effect` (publishing the controller created by the lifecycle effect, R1) and `@next/next/no-img-element` (canvas images are user URLs passed through `safeUrl`, not optimisable assets).
- `EditorShell` gates rendering on the client with `useSyncExternalStore` (server snapshot "Loading…").

**Remaining limitations and risks**
- **Fatal error:** the fallback disposes the controller without writing, so up to the last 800 ms of edits (or anything edited while autosave was paused or off) is lost on reload. Documented in the fallback text (R5).
- **Bare domains** such as `example.com` are unsafe per SPEC §11.5; the field warns, the canvas shows a placeholder.
- **Desktop-oriented layout**; responsive preview is P7. Drag and drop is P6.
- **First paint** shows "Loading…" until mount.
- **E2E ran on the pinned 1.57.0 browsers** (risk R1; WebKit build frozen on macOS 13).
- **Feature-layer branch coverage** is 81.79%; there is no layer threshold, and gaps are no-op guards (listed above).
- **Exported `<title>`** check for US-6 is P8.
- **`safeUrl` is stricter than necessary** for relative URLs with whitespace before a colon (see the final self-review). Fails safe.
- **TD-1:** the test-only axe `Page` type cast (ADR-011).
- **The antd-warning guard is blind inside one test** (`EditorErrorBoundary.test.tsx` replaces `console.error` to hide React's expected error logs). It renders the same components as other guarded tests. UI paths not rendered in any component test are covered only by the static grep below and the dev-console check, not by the guard.

**Manual-review finding and correction (human, 2026-12-07)**
- **Finding:** during the manual browser review, the Next.js dev overlay showed `` Warning: [antd: Divider] `type` is deprecated. Please use `orientation` instead. `` (`Toolbar.tsx:65`).
- **API check against the installed antd 6.7.2** (`node_modules/antd/es/*/index.d.ts` and runtime warnings): `Divider.type` → `orientation`; `Space.direction` → `orientation`; `Alert.message` → `title`; the `List` component itself is deprecated (its suggested replacement `Listy` is a virtualised list).
- **Audit of all P5 UI:**
  - Runtime: a component-test run with full console output (`vitest --silent=false`) logged exactly those four warnings (Divider 88, Space 144, Alert 24, List 4 occurrences).
  - Static: a grep of `src` for every `@deprecated` prop declared by the antd components we import (Space, Alert, Divider, List, Layout, Typography, Button, Tooltip, Form, Input, InputNumber, Select, ColorPicker, Switch, Modal, Flex) found the same four and nothing else.
- **Fixes (no behaviour or design change):**
  - `Toolbar.tsx`: `<Divider orientation="vertical" />` (2×).
  - `FieldControl.tsx`, `PersistenceBanners.tsx`: `<Space orientation="vertical">` (7×).
  - `PersistenceBanners.tsx`: `Alert` `message` → `title` (5×).
  - `PersistenceBanners.tsx`: the backup list uses a plain `<ul aria-label="Backups">`/`<li>` with the same buttons and "No backups" empty text, instead of the deprecated `List`. A virtualised `Listy` would add complexity for a handful of items.
- **Why the pipeline missed it:**
  1. antd emits these warnings only when `NODE_ENV !== 'production'`. E2E (and its console-error check in `smoke.spec.ts`) runs against the production build, where they're stripped.
  2. The component tests did emit them, but Vitest 5 hides console output from passing tests by default (`--silent` defaults to `passed-only`), and nothing treated a warning as a failure. A probe confirmed both: the warning reached `console.error` with `NODE_ENV=test`, and showed up only with `--silent=false`.
- **Regression protection** (existing infrastructure, no new dependency): `vitest.setup.ts` records any `[antd…]` message passed to `console.error` or `console.warn` and **fails the test** in `afterEach`. Messages still print; nothing is suppressed.
  - RED before the fixes: 27 tests in 4 files failed, naming the four deprecations.
  - GREEN after: 104/104 dom-project tests, and a full-console run shows 0 antd warnings.
  - Still detects: reintroducing `Divider type` in an isolated copy fails 5/5 Toolbar tests.
  - The backup-list test gained assertions (list item, Download button, "No backups" after delete); none removed.
- **Dev-mode browser check** (one-off scratchpad script, headless Chromium against the human's running `next dev` on port 3000, with its own storage): 0 console errors or warnings across the recovery banner with backup list, heading and section properties, toolbar and a confirmation modal.
- **Lint:** the guard first used `console[level]`, which the project's `no-console` rule rejects. It was rewritten to name `console.error`/`console.warn` explicitly, with no suppression.

**Review checkpoint:** required, including a demonstration of the running app (instructions in the P5 final report).

**Status: completed, reviewed and approved (human, 2026-12-07); committed as `c12de51`** ("Complete Phase 5 editor UI, properties, shortcuts, and persistence wiring"; 60 files; not pushed).
- **Review path:** implementation report → final self-review (2 findings fixed test-first) → acceptance of TD-1 → manual browser review (antd deprecation finding corrected, test guard added) → approval → commit.
- **Final verification before the commit:** `npm run verify` exit 0 (784/784 tests, E2E 69/69 on Chromium, Firefox and WebKit); `git diff --cached --check` exit 0. The evidence above is unchanged.
- **Carried forward:** TD-1 (ADR-011, reassess at P10) and the remaining limitations listed above.

---

## P6 — Drag and drop
**Goal:** Pointer and keyboard drag that follows the hierarchy rules, with one history entry per drop.
**Delivers:** FR-2 (drag from the library), FR-6, FR-7. **SPEC:** §8.

**Approved decisions (human, 2026-12-07; plan revision 2).** SPEC §7 and §8 are updated accordingly.
| ID | Decision | Docs |
|---|---|---|
| P6-D1 | `resolveDrop(doc, source, slot) → DropPlan \| null`. Slots are pre-removal insertion slots; only core decides validity, by dry-running `moveNode`/`addNode`. | SPEC §8.3 |
| P6-D2 | Root gaps `root-gap:<i>` (above, between, below Sections; fills an empty page). Sections valid there; leaves invalid except on an empty page (D4). | SPEC §8.1 |
| P6-D3 | Static layout: an insertion indicator plus a `DragOverlay` chip with a "Not allowed here" state; no sortable transforms. | SPEC §8.1 |
| P6-D4 | Drag state in the feature layer; during a drag all document-changing controls are disabled and all shortcuts ignored; snapshot guard on drop; cleanup on drop, cancel and unmount. | SPEC §7, §8.4 |
| P6-D5 | Always-present drag-handle buttons ("Drag Heading: Welcome"), siblings of the select target; library items pointer-draggable only, with a click guard after a drag. | SPEC §8.2 |
| P6-D6 | A valid drop: one history entry, node selected, focus to the moved node's handle (or the added node's select target); no-op or invalid: no state change; 1-based announcements. | SPEC §8.4 |
| P6-D7 | Keyboard drags step through `dropSlots(doc, source)` (document order; no-op slots merged; empty Sections reachable); no geometry. | SPEC §8.2 |
| P6-D8 | Pointer targeting by innermost hit-testing with no nearest-target fallback; the slot is recomputed on every move and again on drop. | SPEC §8.3, §8.4 |

Defaults accepted with the plan: Section interiors are invalid targets for Section drags; Export JSON and downloads stay enabled during a drag; row Sections use the linear arrow order.

**Tasks**
- [x] `resolveDrop` and `dropSlots` in `core/model/drop.ts` (pure, test-first, validated by dry-running `moveNode`/`addNode`; moved here from P2 by decision D2; P6-D1, P6-D7).
- [x] Pure feature helpers: drop-zone IDs, innermost hit-testing and hit → slot mapping (P6-D8), keyboard slot cursor (P6-D7), announcements.
- [x] `DndContext` with pointer (6 px) and keyboard sensors; drag-handle buttons; pointer-only library draggables with the click guard (P6-D5).
- [x] Drop zones: leaf frames, Section bodies and headers, root gaps (P6-D2); insertion indicator and `DragOverlay` chip with "Not allowed here" (P6-D3); custom announcements.
- [x] Lifecycle: indicator recomputed on every move and the drop on release; one `applyEdit` on drop; nothing on cancel; snapshot guard; all document-changing controls and shortcuts disabled while dragging; cleanup (P6-D4, P6-D6).
- [x] E2E (all three browsers): US-4 (keyboard and pointer), US-1 drag criteria, invalid drops (Section into Section, leaf in a root gap, outside the canvas), library click guard, drop → undo, cancel, axe during a drag.

**Acceptance criteria**
- All US-4 criteria pass.
- Drop → undo restores the previous order in one step.
- A cancelled drag leaves history unchanged.

**Verification:** `npm run verify`

**Evidence** (2026-12-07, Node 24, macOS 13):
| Command / check | Result | Key numbers |
|---|---|---|
| `npm run verify` | ✅ exit 0 | format, lint (0 warnings), typecheck, coverage, build, E2E all passed |
| Unit + component (Vitest, in verify) | ✅ 910/910 in 50 files | 784 baseline kept, +126: core `drop` 46 (incl. 300 seeded cases vs the real operations), dnd helpers 42, controller 21, indicator 7, provider integration 10 |
| Coverage (thresholds unchanged) | ✅ | overall 97.34% statements / 91.75% branches / 98.38% lines; `core/model` 99.42% / 98.09% / 100%; `features/dnd` 96.42% / 85.45% / 98.61% |
| E2E (Playwright, Chromium + Firefox + WebKit) | ✅ 105/105 | 35 × 3; new `drag-drop.spec.ts` 12 × 3 (keyboard US-4, pointer midpoint, empty Section, root reorder, 3 invalid drops, library add/click guard, drop → undo, Esc cancel, axe mid-drag) |
| Red phase | ✅ confirmed | `drop.test.ts`, `dndHelpers.test.ts`, `dragController.test.ts` failed (modules missing) before implementation |
| `git diff --check` + untracked files | ✅ | no whitespace errors |
| `git diff --quiet c12de51 -- package.json package-lock.json vitest.config.mts` | ✅ exit 0 | no dependency, lockfile or threshold change |
| Grep: `dangerouslySetInnerHTML`, `.only`/`.skip`, `eslint-disable`, `@ts-ignore` in new code | ✅ none | |

**Deviations and changes to existing tests (for review)**
- `resolveDrop`/`dropSlots` live in `core/model/drop.ts`, not `placement.ts` (the approved plan's location would create an `operations` ↔ `placement` import cycle). SPEC §8.3 updated.
- SPEC §8.2 and §8.4 wording aligned with the build: custom keyboard coordinate getter (the stale `sortableKeyboardCoordinates` line removed); **Tab cancels** a keyboard drag; the overlay is pointer-only; announcements come from an editor-owned `aria-live` region (dnd-kit's are silenced).
- `tests/e2e/fixtures.ts` `waitForSaved` and one assertion in `persistence.spec.ts` now address the status bar via the footer: dnd-kit always renders a second (silent) `role="status"` region, which made the unscoped query ambiguous. Same expected text.
- `vitest.setup.ts`: jsdom `scrollIntoView` stub (dnd-kit calls it), like the existing `matchMedia`/`ResizeObserver` stubs.
- `EditorDndProvider.test.tsx` sets `testTimeout: 15_000` for that file: its first full-layout render timed out once at the 5 s default under parallel coverage load (1.3 s in isolation). Assertions unchanged.
- `FocusRequest` takes an optional target (`'select'` default, `'handle'`); existing callers unchanged. The node-label helper moved from `NodeFrame` to `canvas/nodeLabel.ts` for reuse.
- Layout: drag handles beside each select target, and 12 px root gaps replace the 12 px Section bottom margin (static; no shift during a drag).

**Status: completed, reviewed and approved (human, 2026-12-07); committed as `49c8851`** ("Complete Phase 6 drag-and-drop implementation"; 35 files; not pushed).
- **Review path:** implementation report → manual browser review (13/13 checks passed) → approval of the implementation and all five reported decisions, including the test-harness adjustments → commit.
- **Final checks before the commit:** the `npm run verify` evidence above (exit 0) is the final run, with no code changes since; `git diff --cached --check` exit 0; no dependency, lockfile or threshold change staged. The evidence above is unchanged.

**Review checkpoint:** required.

---

## P7 — Responsive preview and preview mode
**Goal:** Canvas width switching and a chrome-free preview.
**Delivers:** FR-13, FR-14. **SPEC:** §10.

**Approved decisions (human, 2026-12-07; plan revision 2 plus one clarification).** SPEC §7, §8.4 and §10 are updated accordingly.
| ID | Decision | Docs |
|---|---|---|
| P7-D1 | Reuse the store's `ui.breakpoint`/`ui.mode`: UI state, never in history, never autosaved, not persisted (reload → Desktop, edit). | SPEC §10.2 |
| P7-D2 | The canvas region is the frame: exactly 1280/768/375 px (logical), centred, no inner padding, no clipping. ~~No transforms; the work area scrolls horizontally.~~ Superseded by P7-D9 (2026-12-07). | SPEC §10.2 |
| P7-D3 | `core/export/baseStylesheet(scope)`: scope contract (one lowercase class or `body`), four rules, each full selector in one `:where()`; shared with P8. | SPEC §10.3 |
| P7-D4 | Preview: renderers only; preview bar replaces the toolbar; panels mounted but hidden (`display: none` + `inert`); banners and status bar stay. | SPEC §10.5 |
| P7-D5 | Preview is read-only (Esc exits without deselecting; other shortcuts ignored; canvas clicks keep the selection; no drags), except the confirmation-gated persistence banner actions. | SPEC §7, §10.5 |
| P7-D6 | Focus and scroll: save both scroll positions on entering, restore them clamped on exit; focus "Exit preview" / "Preview"; nothing on mount. **Clarification:** a breakpoint chosen inside preview is kept on exit. | SPEC §10.5 |
| P7-D7 | Breakpoint selector "Preview width"; it and "Preview" are disabled during a drag. | SPEC §8.4, §10.2 |
| P7-D8 | E2E default viewport 1920 × 1080; representative coverage kept at 1280 × 720 and added at 1024 × 768. | `playwright.config.ts` |
| P7-D9 | Auto-fit (review round 3, approved 2026-12-07): the frame is drawn at `scale = min(1, available ÷ logical)` with a CSS transform and a sizer. No minimum scale. A read-only "Canvas N%" indicator on the right of the footer, outside the live region. Canvas controls scale with the page (no overlay layer). Applies in edit and preview mode. No iframe, no dependency. | SPEC §8.3, §10.2, §10.4, §10.5 |

**Tasks**
- [x] Breakpoint selector; logical-width frame ~~with horizontal scroll (no transform scaling)~~, scaled to fit the work area, never above 100% (P7-D9).
- [x] Scoped `.aiwb-canvas` base CSS shared with the export base stylesheet.
- [x] Preview mode (no `NodeFrame`); Esc to exit, preserving selection and scroll.
- [x] Confirm breakpoint and mode changes create no history entries.
- [x] E2E: US-7.

**Acceptance criteria:** All US-7 criteria pass; row Sections wrap at 375 px. Added by P7-D9: no frame-caused horizontal scrolling at 1920/1440/1280/1024 in edit and preview mode; layout identical at every scale; pointer and keyboard drag and drop accurate at fractional scales.

**Verification:** `npm run verify`

**Evidence** (2026-12-07, Node 24, macOS 13):
| Command / check | Result | Key numbers |
|---|---|---|
| `npm run verify` | ✅ exit 0 | format, lint (0 warnings), typecheck, coverage, build, E2E all passed |
| Unit + component (Vitest, in verify) | ✅ 947/947 in 52 files | 910 baseline kept, +37: `baseStylesheet` 21, preview/layout/drag-guard integration 16 |
| Coverage (thresholds unchanged) | ✅ | overall 97.35% statements / 91.79% branches / 98.38% lines; `core/export`, `features/editor/preview`, `features/editor/canvas` 100% |
| E2E (Playwright, Chromium + Firefox + WebKit) | ✅ 165/165 (first run) | 105 baseline kept (assertions unchanged, now at 1920 × 1080) + `responsive-preview.spec.ts` 20 × 3: 11 at 1920 × 1080, 7 at 1280 × 720, 2 at 1024 × 768 |
| Red phase | ✅ confirmed | `baseStylesheet.test.ts` and `preview.test.tsx` failed (modules missing) before implementation |
| `git diff --check` + untracked files | ✅ | no whitespace errors |
| `git diff --quiet 523048e -- package.json package-lock.json vitest.config.mts` | ✅ exit 0 | no dependency, lockfile or threshold change |
| Grep: `dangerouslySetInnerHTML`, `.only`/`.skip`, `eslint-disable`, `@ts-ignore` in changed/new code | ✅ none | |

**Manual review round 1 (human, 2026-12-07): not approved, 4 layout defects.**
| # | Reported | Reproduced (Playwright, real layout, 3 browsers × 1920/1440/1280/1024) | Root cause |
|---|---|---|---|
| 1 | Toolbar buttons vertically clipped | Yes at 1440, 1280, 1024 (all browsers); not at 1920. "Undo" at y = −18.5, first row above the viewport | AntD `Layout.Header` has a fixed `height: 64px` and `line-height: 64px`. P7 added the selector and "Preview" (~330 px), so the toolbar wraps below ~1440 px. The 2-row toolbar (132 px, each row ~66 px because every item inherits the 64 px line-height) was centred in the 64 px header: it spilled 34 px above the viewport and 34 px over the work area below. |
| 2 | Wrapped "Preview" row not accommodated | Yes: second row at y 50–82 painted over the canvas/panels (header ends at 64) | Same cause: fixed header height. |
| 3 | Title and controls misaligned | Yes: title centred at 32 px, rows at −2 and 66 | Same cause. |
| 4 | Footer status partially clipped | App layout: no (footer 31 px, fully inside the viewport, no page scroll, in all 12 measurements). Dev server: yes, the Next.js dev indicator (default bottom-left) is drawn over "All c…" | Dev-only overlay, not the app layout; production builds have no indicator. |

**Correction (test-first):**
- **Red:** new `tests/e2e/editor-layout.spec.ts` (4 viewports × edit/preview) asserts real geometry and hit-testing: every header control and the title lie inside the viewport *and* the header, `elementFromPoint` at each control's centre and inset corners hits the control (nothing clipped or painted over it), controls in one row share a vertical centre, the title is centred in the header, the work area starts below the header, the footer save status is inside the viewport and unobscured, the page itself doesn't scroll, and real clicks on "Add Heading", "Undo" and "Mobile" work. Before the fix: 6/8 failed in Chromium (all viewports below 1920).
- **Fix 1** (`EditorLayout.tsx`, header style only): `height: auto`, `minHeight: 64`, `lineHeight: normal`, `paddingBlock: 8`. Single row: unchanged 64 px. Wrapped: 85 px, both rows visible, the editor below shrinks (flex column, 100vh). No other style, component or AntD theme change.
- **Fix 2** (`next.config.ts`, dev only): `devIndicators: { position: 'bottom-right' }`, so the Next.js indicator no longer covers the save status. Not testable in the production-build E2E; checked by manual review.
- **Green:** layout spec 24/24 and preview spec 60/60 on all three browsers, then the full gate (below).

| Command / check (after correction) | Result | Key numbers |
|---|---|---|
| `npm run verify` | ✅ exit 0 | format, lint (0 warnings), typecheck, coverage, build, E2E |
| Unit + component | ✅ 947/947 in 52 files | unchanged (layout behaviour is not observable in jsdom) |
| Coverage (thresholds unchanged) | ✅ | overall 97.35% statements / 91.79% branches / 98.38% lines (unchanged) |
| E2E, Chromium + Firefox + WebKit | ✅ 189/189 | 165 previous + `editor-layout.spec.ts` 8 × 3 = 24 |
| Header height (production build, Chromium) | ✅ | 64 px at 1920 × 1080; 85 px (2 rows) at 1440 × 900, 1280 × 720, 1024 × 768 |

**Manual review round 2 (human, 2026-12-07): header fix confirmed; compact toolbar requested before closeout.** The toolbar was functional but too wide: "Preview" wrapped to a second row at common desktop widths.

**Refinement (presentation only, test-first):**
- **`HeaderBar.tsx` (new):** the shared header layout for edit and preview mode. It has three groups: start (title, then Undo/Redo and Duplicate/Delete), centre (width selector) and end (Import JSON, Export JSON, New page, Preview; in preview mode, "Exit preview"). Both side groups grow equally from zero, so the selector is centred in the header whenever each side fits in its half. A group never wraps internally, so on narrow windows whole groups move to a second row and the header grows (round 1 fix kept).
- **Toolbar:** Undo, Redo, Duplicate and Delete are icon-only buttons in two `Space.Compact` pairs. Their accessible names are unchanged ("Undo", …, via `aria-label`), and each has a tooltip with its shortcut. "Preview" is `type="primary"`. The `toolbar-*` test IDs, disabled rules and drag guards are unchanged.
- **Selector:** AntD `DesktopOutlined`/`TabletOutlined`/`MobileOutlined` icons; the icon's label names each radio ("Desktop", …). Tooltips add the width ("Mobile (375 px)"). It now uses the default control height (32 px, same as the buttons); it is still a radio group, with arrow keys, one tab stop, checked state and drag-disable unchanged.
- **The title** moved into the bar's start group (it was a sibling before), so centring is measured against the whole header. It is still the page's only `h1`.
- **Contrast (found by the existing axe tests, not by eye):** AntD's primary blue with white text is 4.1:1, and its hover blue (also the hover text colour of default buttons) is 3.0:1, both below WCAG AA. The axe tests failed for "Preview" (primary) and for "Exit preview" (hovered, because it now sits under the pointer that clicked "Preview"). Fix: the header only (`ConfigProvider` around `HeaderBar`) uses darker steps of the same AntD blue palette for Button: #0958d9 (6.2:1), hover #003eb3 (9.0:1), active #002c8c (12.1:1). Same approach as the existing `EditorShell` contrast tokens.
- **Tests:**
  - **Unit (+5):**
    - group order
    - icon-only buttons with accessible names and tooltips
    - Preview primary
    - selector icons, names and tooltips
    - preview-bar groups
    - Red phase confirmed: 5 failed before the implementation.
  - **E2E `editor-layout.spec.ts` (now 10 tests × 3):**
    - one row at 1920, 1440 and 1280 in both modes (all controls and the title share one vertical centre)
    - selector centred in the header (≤ 1 px)
    - start and end groups clear of the selector
    - controlled 2-row wrap at 1024 in edit mode
    - no page-level horizontal overflow
    - arrow-key navigation of the selector
    - hover tooltips
  - The geometry checks move the pointer away first, because a hover tooltip legitimately overlays its neighbours.

| Command / check (after refinement) | Result | Key numbers |
|---|---|---|
| `npm run verify` | ✅ exit 0 | format, lint (0 warnings), typecheck, coverage, build, E2E |
| Unit + component | ✅ 952/952 in 52 files | +5 |
| Coverage (thresholds unchanged) | ✅ | overall 97.36% statements / 91.79% branches / 98.39% lines |
| E2E, Chromium + Firefox + WebKit | ✅ 195/195 | 189 + 6 (2 new layout tests × 3); no existing selector or assertion changed |
| Earlier verify attempts | ❌ then ✅ | (a) 9 axe failures: the contrast defect above, fixed. (b) 1 Firefox failure in `undo-redo.spec.ts` (typing burst split into two history entries) while I had started a second production server for screenshots; the same spec passed 40/40 with `--repeat-each=10` in Firefox, and the full gate passed with nothing else running. |
| Header (production build, Chromium) | ✅ | edit: 64 px, one row at 1920/1440/1280; 89 px, 2 rows at 1024. Preview: 64 px, one row at all four |

**Manual review round 3 (human, 2026-12-07): auto-fit canvas.** The compact toolbar was accepted. The fixed-width Desktop frame caused horizontal scrolling whenever the work area was narrower than 1280 px. After a planning step (approaches compared: CSS transform + sizer, CSS `zoom`, scaled iframe, a Fit/100% toggle), the transform approach was approved with decisions P7-D9: no minimum scale, a footer indicator, chrome scales with the page, both modes.

**Implementation (test-first):**
- **`canvas/fit.ts` (new):** `fitScale` (≤ 1, rounded down to a thousandth, 1 when unmeasured), `scalePercent` and `contentBox`.
- **`Canvas.tsx`:**
  - a sizer wrapper; the frame keeps its logical width and gets `transform: scale(s)` from the top-left (none at 100%)
  - minimum height = visible height ÷ s
  - applied directly in a layout effect on breakpoint or mode changes and by `ResizeObserver` (work area and frame)
  - `data-scale` attribute
- **`EditorLayout.tsx`:**
  - `scrollbar-gutter: stable`
  - scroll saved in page units and restored × the current scale, computed with the same `fitScale` and a live measurement
  - footer "Canvas N%" indicator outside the live region, with a 64 px end margin clear of the dev indicator
- No changes to drag and drop, core, the store, schema, renderers or dependencies.
- **Defect found by the new E2E tests (from round 2):** at 1024 px the selector's hover tooltip opens over the second header row. AntD keeps a hovered tooltip open, so it could cover and block "Preview" (intermittent: 2/15 runs, "tooltip intercepts pointer events"). **Fix:** header tooltips ignore the pointer (`ConfigProvider tooltip.styles.root.pointerEvents: none` in `HeaderBar`). Regression test: with each selector tooltip open, `elementFromPoint` at every second-row button's centre must hit the button. Without the fix it failed in all three browsers; with it, it passes, and the 1024 fit test passed 15/15 under `--repeat-each=5`.
- **Approved assertion changes** (they encoded the superseded fixed-width decision), all in `responsive-preview.spec.ts`:
  - 1280 × 720 "the work area scrolls horizontally" → "Desktop is scaled to fit: no horizontal scrolling"
  - the 1280 × 720 tall-page scroll restore no longer sets `scrollLeft` (it is asserted to be 0)
  - 1024 × 768 "a pointer drop in the scrolled frame" → "…in the scaled frame (scale < 0.5)"

  No other assertion changed. "Never scaled with transforms" (1920) still passes unchanged, because the scale is 1 there.

**Measured scales** (production build, Chromium; edit / preview):
| Window | Desktop | Tablet | Mobile |
|---|---|---|---|
| 1920 × 1080 | 100% / 100% | 100% / 100% | 100% / 100% |
| 1440 × 900 | 66% / 100% | 100% / 100% | 100% / 100% |
| 1280 × 720 | 54% / 96% | 90% / 100% | 100% / 100% |
| 1024 × 768 | 34% / 76% | 56% / 100% | 100% / 100% |

| Command / check (after auto-fit) | Result | Key numbers |
|---|---|---|
| `npm run verify` (no concurrent processes) | ✅ exit 0 | format, lint (0 warnings), typecheck, coverage, build, E2E |
| Unit + component | ✅ 963/963 in 53 files | +11: `fit.test.ts` 6, auto-fit integration 5. Red phase confirmed (missing module / 5 failing) |
| Coverage (thresholds unchanged) | ✅ | overall 97.27% statements / 91.48% branches / 98.37% lines; `fit.ts` 100% lines, `Canvas.tsx` 100% lines |
| E2E, Chromium + Firefox + WebKit | ✅ 249/249 | 195 + 54: `canvas-fit.spec.ts` 17 × 3 (4 viewports × 3 breakpoints × 2 modes; layout identical across scales and resizes; no history/autosave; indicator; pointer midpoint, empty Section, root gap, library drop, keyboard move, selection, node toolbar, undo/redo, reload at 54% and 34%; genuine overflow; vertical scroll; scroll restore across a resize) + tooltip regression 1 × 3 |
| Dev indicator vs scale indicator (dev server, Chromium) | ✅ | badge x 968–1004 / 1864–1900; indicator ends at x 960 / 1856 (8 px gap) at 1024 / 1920 |

**Deviations from the approved plan (for review)**
- **Selector control:** AntD `Radio.Group` (`optionType="button"`), the approved P7-D7 fallback, instead of `Segmented`. `Segmented` puts `tabIndex=0` on its group wrapper in addition to the radio inputs (two tab stops) and hard-codes `aria-label="segmented control"` before props; `Radio.Group` renders a plain `role="radiogroup"` that accepts `aria-label`.
- **Pseudo-elements in the base stylesheet:** CSS does not allow `::before`/`::after` inside `:where()` (such a selector would be dropped). That rule is written `:where(scope, scope *)::before, …::after`: the whole selector is inside `:where()` except the pseudo-element suffix (specificity 0,0,1, still below any class). Pinned by tests; SPEC §10.3 states it.
- **Toolbar `onPreview` prop:** the layout saves the scroll position *before* switching mode (after the switch the browser may already have clamped it); `Toolbar` falls back to `setMode('preview')` when rendered alone (component tests).
- `preview.test.tsx` uses the same documented 15 s per-file timeout as `EditorDndProvider.test.tsx` (full-layout renders under parallel coverage load).

**Limitations**
- Oversized user-configured content (e.g. Section padding or gap wider than the frame, large Button padding or long unbreakable Button labels, very large font sizes) overflows the frame visibly; nothing is clamped (SPEC §10.4). An E2E test documents it.
- `@media` queries would follow the browser viewport, not the frame; none are used (SPEC §10.4).
- In preview an image without `src` still shows the editor placeholder (P8 decides the export output), and Buttons don't navigate.
- Scroll restoration happens once on exit; later content-size changes (e.g. images still loading) can shift it slightly.
- **Auto-fit (P7-D9):** in-canvas chrome (outlines, drop indicators, focus rings, handles, node toolbars, Section labels) and text scale with the page: at 1024 × 768 with both panels open, Desktop is drawn at 34%. All node actions are also in the Properties panel and on the keyboard. Text may look slightly softer at fractional scales. A full-size overlay for chrome would be a later change.
- Genuine content overflow beyond the frame only produces a scrollbar when it exceeds the free space around the scaled frame (by design: it is drawn, not hidden).
- Edit-mode toolbar: one row down to ~1110 px wide, with the selector centred down to ~1250 px. Between those widths it shifts left of centre, because the right group no longer fits in half the header. At 1024 the end group wraps to a second row (header 89 px) and the selector sits at the end of row 1. Not tested below 1024 px; narrower windows would wrap further (the header still grows).
- Tooltips on disabled icon-only buttons may not appear (AntD/browser behaviour for disabled elements); their accessible names are unaffected.
- Outside the header, AntD's default-button hover text (#4096ff, 3.0:1) is unchanged. It is a pre-existing AntD default that the axe tests only see when a button happens to be hovered; changing it app-wide is outside this toolbar-only refinement.
- The Next.js dev indicator still overlays the bottom-right corner in `npm run dev` (over the Properties panel's bottom edge / empty footer area); it isn't present in production builds.

**Status: completed, reviewed and approved (human, 2026-12-07); committed as `403b2dc`** ("Complete Phase 7 responsive preview, compact toolbar, and auto-fit canvas"; 24 files; not pushed). The hash was added afterwards, with the portfolio documentation.
- **Review path:** plan (2 revisions + 1 clarification) → implementation report → manual review round 1 (header clipping, footer overlap: fixed) → round 2 (compact toolbar) → round 3 (auto-fit canvas, P7-D9) → manual browser review passed → explicit approval of Phase 7, including the compact toolbar, responsive preview mode and auto-fit canvas scaling → commit.
- **Final checks before the commit:** the last `npm run verify` (exit 0, run alone: 963/963 unit and component, 249/249 E2E, coverage 98.37% lines) is the final full run. After it, only documentation and one `playwright.config.ts` comment changed; `format:check`, `lint` and `typecheck` were re-run on that state. `git diff --cached --check` is clean. No dependency, lockfile or threshold change; no secrets, temporary scripts or generated artifacts staged.

**Review checkpoint:** required.

---

## Post-P7 changes (between phases; not a phase)
Work approved by the human after the P7 closeout and before P8. It doesn't change any P7 decision.

**Application name (approved 2026-12-07; commit `86e2ae2`).** The visible title and page metadata are now "Visual Website Builder", and the `package.json` description lists only implemented features. Only the four title assertions in tests changed. PRD, SPEC and AGENTS.md keep the original name, "AI-Assisted Website Builder & Inspector", deliberately: it names the full planned scope, including the inspector (P9). "AI-assisted" describes how the project is built, not an application feature.

**Verification chronology.** Historical evidence above is unchanged.

| Run | Code verified | Result |
|---|---|---|
| P7 final `verify` | the P7 tree, committed as `403b2dc` | exit 0; 963/963 unit and component; 249/249 E2E; 98.37% lines (P7 evidence above) |
| Portfolio `verify` | the working tree after the title rename, before the portfolio commit. The commit then added only Markdown provenance and hash updates. | exit 0; identical numbers. Previously recorded only in the README. |
| Independent P7 review (`/phase-review 7`, fresh session, human-run) | exactly `86e2ae2` | exit 0; 963/963 in 53 files; E2E 249/249 (Chromium, Firefox, WebKit 83/83 each; 0 flaky, 0 retries); 97.27% statements, 91.48% branches, 98.37% lines |
| Follow-up `verify`, first attempt | `86e2ae2` plus the follow-up changes, before the E2E helper fix | **exit 1.** format, lint, typecheck and build passed; 965/965 in 53 files (+2, F1); 97.27% statements, 91.48% branches, 98.37% lines. E2E 248/249: one intermittent failure, below. |
| Follow-up `verify`, after the approved test-only helper fix | `86e2ae2` plus all follow-up changes below | **exit 0.** format, lint, typecheck, build passed; 965/965 in 53 files; E2E 249/249 (83 per browser, 0 flaky, 0 retries); 97.27% statements, 91.48% branches, 98.37% lines |

**Independent P7 review: findings and resolution.** Verdict PASS, no Critical or High findings.

| ID | Severity | Finding | Resolution |
|---|---|---|---|
| F1 | Medium | No test that the persistence banner actions work in preview (SPEC §10.5 exceptions) | Regression tests added to `preview.test.tsx`: "Load newer version" and "Keep mine" in preview, including a not-inside-an-inert-panel check. They passed on the first run, so the behaviour was already correct and no production change was needed. |
| F2 | Medium | Rename and post-P7 verification not recorded in PLAN or the learning log; product name differs between UI and planning docs | Recorded above. The planning documents keep the full-scope name, with the distinction stated. |
| F3 | Low | Non-null `!` in tests without comments (P7 added 6; 73 earlier) | AGENTS.md §6 clarified: in tests, `!` is allowed only after the invariant is established; production code keeps the comment rule. No test refactor. |
| F4 | Low | Unit tests don't reach a few branches: `Toolbar.tsx:98,125`, `EditorLayout.tsx:47` | Deferred to P10 (task added) |
| F5 | Low | No preview test asserts that a Button never navigates (`renderers/index.tsx:66`) | Deferred to P10 (task added) |
| F6 | Info | The learning log's P7 approval note didn't state the commit hash | `403b2dc` added |
| F7 | Info | Two `as` casts, not on external data | No action |

**Intermittent E2E failure found by the first follow-up `verify` (resolved with an approved test-only fix).** Recorded as first found; the resolution follows.
- **Failing test:** `responsive-preview.spec.ts` "the breakpoint selector and \"Preview\" are disabled during a drag (P7-D7)" failed once in Chromium. After the second keyboard pick-up, `ArrowDown`/`Space` had no effect, and the page snapshot shows the drag still active.
- **Repeat runs of that test only, against the same build:** 6 of 120 failed (browsers not captured), then 0 of 120.
- **Not caused by this change set:** it changes no application code or E2E test.
- **Likely cause (unconfirmed):** the known P6 pitfall. `keyboardPickUp` waits for the "current position" announcement, which can appear before dnd-kit attaches its keyboard listener, so an immediate key press can be lost. The same helper pattern exists in `drag-drop.spec.ts`.
- **Proposed fix (approved 2026-12-07):** a test-only change in one shared helper. No assertion was weakened.
- **Root cause confirmed:**
  - dnd-kit's `KeyboardSensor.attach()` calls `onStart` synchronously and adds its `keydown` listener only in a `setTimeout(0)`.
  - A throwaway in-page probe (not committed) recorded the order of events in 30 of 30 runs (10 per browser): "current position" rendered, then the listener attached.
  - So the helper's readiness signal could arrive before the drag accepted keys.
- **Fix:**
  - `keyboardPickUp` now lives once, in `tests/e2e/fixtures.ts`, and is used by `drag-drop.spec.ts`, `responsive-preview.spec.ts` and the inline pick-up in `canvas-fit.spec.ts`.
  - After the announcement it awaits one `setTimeout(0)` in the page. This is an ordering barrier, not a sleep: timers with equal delay run in the order they were scheduled, and the sensor's timer was scheduled first.
  - The same probe showed the barrier resolving after the listener was attached in 30 of 30 runs.
  - Two animation frames were not used, because frames are not ordered against timers.
  - No production code, timeouts, retries or configuration changed.
- **Targeted repeats with the fix:**

  | Run | Chromium | Firefox | WebKit |
  |---|---|---|---|
  | the failing test, 50× | 50/50 | 50/50 | 50/50 |
  | all 31 tests that pick up by keyboard or run near it, 10× | 310/310 | 310/310 | 310/310 |

  Before the fix: 1 failure in the full run, then 6 of 120 and 0 of 120 in repeats.
- **Limitation:** finite repeats cannot prove the race is gone. The confidence comes from the ordering argument and the probe; the repeats are supporting evidence.
- **After the passing `verify` (approved by the human):** the final pre-commit audit removed one stale doc comment left in `responsive-preview.spec.ts` by the helper move. It was a comment-only change. Afterwards format, lint and typecheck passed, and `responsive-preview.spec.ts` passed 60/60 (20 per browser). The full `verify` was not repeated.

**Phase-review skill.** `.claude/skills/phase-review/SKILL.md` is a reusable, human-invoked, review-only skill (ADR-012). Its validation evidence and limitations are in the learning log ("Post-P7").

---

## P8 — Secure HTML export
**Goal:** Deterministic, injection-safe standalone HTML.
**Delivers:** FR-20, NFR-8. **SPEC:** §11.

**Approved decisions (human, 2026-12-07):**
- **P8-D1:** `toHtml(node, ctx: SerializeContext)`.
- **P8-D2:** a shared `PAGE_DEFAULTS` constant for the canvas frame and the export's `body`.
- **P8-D3:** a shared `BUTTON_BASE_CSS` constant.
- **P8-D4:** `<img>` has no `width` attribute.
- **P8-D5:** deterministic, pretty-printed output.
- **P8-D6:** context-specific escaping, once per value.
- **P8-D7:** a golden string plus repeat-equality tests; no snapshot files.
- **P8-D8:** an `exportFileName` extension parameter, and the UI.
- **Refinements:**
  - Standalone means no application runtime, external JavaScript or external stylesheet. Remote images still need the network.
  - Results are reported as neutralization of *the specified corpus*, not as a universal XSS guarantee.
  - US-10 is partly fulfilled; its inspector clause is P9.
- **Human decision during implementation (2026-12-07):** JSON and HTML export share one **"Export" menu** in the header instead of separate buttons. A separate "Export HTML" button broke the approved P7 single-row, centred header at 1440 and 1280 px (verify attempt 1).

**Tasks** (test-first)
- [x] `escapeText`, `escapeAttr`; reuse the existing `safeUrl` from `src/core/export/url.ts` (built in P5, decision P5-D1; no second URL check).
- [x] Add `toHtml` to `ComponentDefinition` (decision D1) and implement it for each component definition; `serializeHtml` (head, base CSS, generated class names, one `<style>`).
- [x] Canvas/export parity test: the same `propsToStyle` declarations appear in both.
- [x] Payload corpus (SPEC §11.6), with string and jsdom DOM assertions over every user-controlled field.
- [x] Snapshot tests: the same document gives identical output (P8-D7: a golden string and repeat equality).
- [x] UI: "Export HTML" (in the "Export" menu) and download (platform).
- [x] E2E: US-10; axe on the exported HTML loaded as a page.

**Acceptance criteria**
- 100% of the payload corpus is neutralized (NFR-8).
- No `<script>`, no `on*` attributes, no `style=""` in output.
- US-10 passes. The P8 part only: its inspector clause, "the inspector reports an unsafe URL", is P9.

**Verification:** `npm run verify`

**Test-first record (red → green, 2026-12-07):**

| Step | Red (before the implementation) | Green |
|---|---|---|
| `escape` | module missing | 8/8 |
| `exportFileName` extension | 1 failed (`.json` instead of `.html`) | 26/26 |
| `toHtml` per component | 26/26 failed (`toHtml is not a function`) | 27/27 (+1 guard test) |
| `serializeHtml` structure, determinism, parity | module missing | 11/11, then the golden test (12/12) |
| UI: button, frame defaults, Button base CSS | 5 failed | 48/48 in the 4 affected files |
| "Export" menu (after the header decision) | 5 failed | 33/33 |

- **Exceptions to test-first:** the security corpus and the E2E spec were written after the code they test. Their first failures were all test-harness bugs, fixed in the tests: the doctype tag check, the stylesheet slice, the download saved without an `.html` extension, an Undo precondition, and Firefox's request events. There were no product defects.
- **Golden string:** reviewed by hand before it was pinned.

**Evidence**
| Check | Result |
|---|---|
| Security corpus (NFR-8) | 22 payloads × 9 user-controlled fields = **198 cases, all neutralized**. Plus 25 CSS-value cases (5 payloads × 5 style values, schema bypassed): every one is dropped by the serializers. Primary evidence is parsed-DOM assertions in jsdom: no `script`, no `on*`, only allowlisted tags and attributes, URL protocols in the allowlist, one `style`, no `style=`, no injected elements. These are supported by context-aware string checks and payload round-trips. This is the specified corpus only, not a universal XSS guarantee. |
| Mutation check (disposable copy, never the tree) | Each mutation is caught by the security suite: `escapeText` not escaping `<` (42 failed), `escapeAttr` not escaping `"` (3), button `href` without `safeUrl` (22), image `src` without `safeUrl` (22), title not escaped (7), `lang` not escaped (8), color serializer accepting any string (10), Text not escaped (7). `escapeAttr` not escaping `'` survives the security suite, because every attribute is double-quoted and so it isn't exploitable; the `escape` unit tests catch it (2 failed). |
| Real browsers (E2E `html-export.spec.ts`, 6 tests at the time; 7 after the Button regression test, see below) | 54/54 in repeated runs (3× per browser). Results: escaped text shown literally; no dialog; no `javascript:` link; `rel="noopener noreferrer"`; no requests besides the file itself; no axe serious or critical violations; computed styles and box sizes equal to the canvas preview at 1280 px. |
| Unit and component | 1240/1240 in 57 files (+275); `core/export` 100% lines, 94.44% branches; overall 98.42% lines, 91.54% branches, 97.31% statements. Thresholds unchanged. |
| Format, lint, typecheck, build | pass |
| Dependencies, lockfile, configuration | unchanged against `4119c7f` (package.json, lockfile, Vitest, Playwright, ESLint, TypeScript) |
| Full `npm run verify`, attempt 1 | **exit 1.** 15 `editor-layout` failures (header no longer centred or single-row) and 1 WebKit typing-burst undo failure. Fixed by the approved "Export" menu; layout assertions unchanged. |
| Full `npm run verify`, attempt 2 | **exit 1.** E2E 264/267: two `html-export` tests timed out in Firefox after the download was saved, and the Firefox typing-burst undo test failed. |
| Diagnosis | Not reproduced in isolation: Firefox export spec 60/60; a full E2E run 267/267. A traced stress run (5 failed / 262) showed Firefox **context teardown hangs** in unchanged specs and the WebKit undo failure. A Firefox-only A/B, 3 rounds each: with the new spec, 2 failures in 1 round (an axe `page.evaluate` timeout in an unchanged spec, and the undo test); without it, 0 failures. That round was also slower (4.0 min vs about 2.4). |
| Full verification, attempt 3 (approved: 2 E2E workers, 2026-12-08) | **exit 0.** Command: `npm run format:check && npm run lint && npm run typecheck && npm run test:coverage && npm run build && PW_SKIP_BUILD=1 npm run e2e -- --workers=2`. This is the `verify` chain with a command-line worker override only; no configuration, timeout, retry, threshold or assertion changed. The competing `next dev` server was stopped first, with approval. Results: format, lint and typecheck pass; 1240/1240 unit and component tests in 57 files; 97.31% statements, 91.54% branches, 96.88% functions, 98.42% lines; build compiled; E2E 267/267 (89 per browser, 0 flaky, 0 retries). |
| **Status before attempt 3** | **Full `verify` not passing.** Every failure seen is a timeout or timing failure in a heavy parallel run, mostly in unchanged tests. No P8 assertion has failed. The likely cause is load on this machine (macOS 13, frozen browser builds; risk R1), made worse by P8's extra tests and browser contexts. It is **not proven**. The remedies (fewer local workers or longer timeouts) change configuration or thresholds and need approval. **Resolution:** the human approved 2 workers for one run (attempt 3, passed). **Root cause still unproven:** the pass is consistent with load, but doesn't prove it. The default worker count may still fail intermittently on this machine. |
| Manual browser review (human, 2026-12-08) | **Found a parity regression:** the Button kept its intrinsic width in the edit canvas but stretched to the full section width in the export. **Retest after the fix:** passed (human, 2026-12-08). |
| Button parity regression: root cause | In edit mode the flex item of a Section is the NodeFrame wrapper `div`, and the inline-block Button sits inside it at its intrinsic size. In preview and in the export, the Button element itself is the flex item. A flex item is blockified, so `align-items: stretch` stretches it across the cross axis: full width in column Sections (1232 px instead of 137 px), full height in row Sections (113 px instead of 37 px). **Preview had the same defect**, so the existing parity test, which compares preview with export, matched two stretched buttons. |
| Button parity regression: test first | New E2E test `HTML export: Button size and position match the canvas (regression)`. It covers linked and unlinked (empty and `javascript:`) buttons in column Sections aligned stretch / center / end, and in a stretching row Section with a taller sibling. It compares each button's own `offsetWidth` and `offsetHeight` in edit mode, preview and the export, plus its offsets within its Section between preview and export. **Red:** failed in all 3 browsers (widths 1232 vs 137/151; heights 113 vs 37). **Green:** 21/21 for the whole export spec after the fix. |
| Button parity regression: fix | `BUTTON_BASE_CSS` (shared by the canvas renderer and the export, P8-D3) gains `width: fit-content; height: fit-content`, placed after `display: inline-block`. A non-`auto` cross size is never stretched; `center` and `end` still position the Button, and its own declarations still follow the base. The golden string's Button rule and the SPEC §11.2 Button row were updated to match; no assertion was weakened. |
| Full verification, attempt 4 (after the fix, 2026-12-08) | **exit 0.** Same command as attempt 3 (2 E2E workers). Results: format, lint and typecheck pass; 1240/1240 unit and component tests in 57 files; 97.31% statements, 91.54% branches, 96.88% functions, 98.42% lines; build compiled; E2E **270/270** (90 per browser). Note: a `next dev` server that I hadn't started was running during this run. |

**Deviations:**
- the "Export" menu (approved)
- one assertion list updated for the new menu (`Toolbar.test.tsx` end group, back to 4 buttons)
- tests that clicked "Export JSON" now open the menu first, with the same assertions

**Deferred enhancement (human decision, 2026-12-08; not in P8, not scheduled): E1, configurable Button width.**
- **Today:** the Button has no width property in the schema, the properties panel or `propsToStyle`. It is always `fit-content` (the P8 fix above, which the human chose to keep).
- **Wanted:**
  - **Auto:** intrinsic width, the default and today's behaviour.
  - **Full width:** 100%.
  - **Custom:** a px or % width.
- **Requirements:**
  - The same size in the edit canvas, preview and the HTML export.
  - A backward-compatible, *optional* schema field, so a missing value means Auto and existing documents stay valid. Adding it is a schema-change approval checkpoint (AGENTS.md §8).
  - Serialized through the shared `cssValues` / `propsToStyle` path, placed after `BUTTON_BASE_CSS` so it overrides `width: fit-content`.
  - Regression tests that compare the button's actual dimensions across all three views, like the P8 Button regression test.
- **Known concern, NodeFrame percentages:**
  - In edit mode the Button sits inside the NodeFrame wrapper and its selection `div`. In preview and the export it is a direct flex item of the Section.
  - A **% width**, including Full width, therefore resolves against the wrapper's content box in edit mode, but against the Section's content box in preview and the export. Pixel widths are unaffected.
  - The design must make these match before E1 ships. Options include giving the wrapper the Button's width rule, or a measured test-first change to how the frame is laid out.

**Independent P8 review (`/phase-review 8`, fresh session, human-run, 2026-12-08).** Verdict **PASS**, no Critical or High findings. It verified the tree before the Button fix, using the 2-worker override: 1240/1240, 98.42% lines, E2E 267/267.

| ID | Severity | Finding | Resolution (human, 2026-12-08) |
|---|---|---|---|
| F1 | Medium | Plain `npm run verify` (default E2E workers) has never passed for P8: it failed twice with intermittent timeouts. It passes with `--workers=2`. | **Accepted:** the 2-worker local verification is the P8 gate. The default Playwright configuration is unchanged. The instability at the default worker count is unresolved, with an unproven root cause (see Diagnosis above). |
| F2 | Low | The P8 status used 🟡, which isn't in the status legend. | Fixed at closeout (✅ Done). |
| F3 | Low | The P8 metrics row was empty, and the learning log said "not yet approved". | Fixed at closeout. |
| F4 | Low | The CSS-injection tests cover 5 style keys. The E2E parity test has no Image. | **Deferred** (optional; P10 task). |
| F5 | Low | The manual browser review hadn't been performed. | **Done:** the human's review found the Button regression, and the human retest after the fix passed. |

**Targeted follow-up review (after the Button fix, 2026-12-08).** Verdict **PASS**, no Critical, High or Medium findings. It reused the attempt 4 evidence: since that run only PLAN changed, with the E1 entry.

| ID | Severity | Finding | Resolution (human, 2026-12-08) |
|---|---|---|---|
| N1 | Low | The README roadmap still showed P8 as "Not started". | Fixed at closeout. |
| N2 | Low | A PLAN evidence row said "6 tests" for the export spec, which now has 7. | Fixed at closeout. |
| N3 | Low | The renderer unit test doesn't assert the new `width` and `height` `fit-content` declarations. They are covered by the golden string and the E2E size test. | **Deferred** (optional; P10 task). |

**Final approval (human, 2026-12-08):** Phase 8 approved. This includes P8-D1 to D8, the "Export" menu, the Button `fit-content` fix, the 2-worker local gate (F1), and the deferral of F4, N3 and E1 (configurable Button width, above).

**Review checkpoint:** done. Independent review PASS, targeted follow-up PASS, human approval 2026-12-08. The commit needs separate approval.

---

## P9 — Inspector
**Goal:** Rule-based a11y, SEO, design and security analysis behind the provider interface.
**Delivers:** FR-21, FR-22, FR-23. **SPEC:** §12 (and §5.1, §10.3, §11.2 for the amendments below).

**Approved decisions (human, 2026-12-10: plan, then refinements):**
- **P9-D1:** the right panel holds "Properties" (default) and "Inspector (n)" tabs; `ui.inspectorOpen` is the active tab. The header is not touched.
- **P9-D2 / D2′:** the inspector uses the heading sizes and weights that actually render, from one table, verified against computed styles in edit, preview and export in all three browsers.
- **P9-D3 / D3′ / D3″:** `state/inspectorController.ts` (provider and debounce injected): 300 ms debounce, one `AbortController` per run, only the latest run may apply results or end `running`, failures handled, disposal safe; automatic runs only on a change of `history.present`.
- **P9-D4:** `inspector` store slice with a store-side stale guard; no history effect.
- **P9-D5 / D6:** rule interpretations (trimming, first heading, text-bearing nodes, inherited colour, unrounded comparison with truncated display, page issues not activatable); ids `<ruleId>:<nodeId|page>` and deterministic order.
- **P9-D7 / D7′:** no user content in messages; native-button issues; focus stays on the activated issue and moves to the summary if that issue disappears; no live region.
- **P9-D8 / D8′:** the 2-worker gate; no configuration, retry, timeout, threshold or assertion changes.
- **Failed runs (human requirement, 2026-12-10):** a failed run, including a failed manual Run on an unchanged document, is never shown as current. Implemented as a `failed` flag in the inspector slice (SPEC §5.1).
- **Scope amendment, heading sizes (human, 2026-12-10):** the D2′ parity test found that the frozen WebKit build renders every default `h1` at 21px (legacy "h1 inside `<section>` is 1.5em" rule), Chromium and Firefox at 28px. The human chose to state explicit h1–h6 sizes in the shared base stylesheet (`HEADING_FONT_SIZES_EM`, the current standard's values), so all three browsers render identically, and the inspector reads the same table. The P8 golden string gained exactly those six lines; SPEC §10.3, §11.2 and §12.3 were updated.

**Tasks** (test-first for rules)
- [x] `Issue` (Zod), `Rule`, `InspectorProvider` types; `createRuleBasedProvider`.
- [x] `contrast.ts` (WCAG luminance, alpha compositing, effective background) tested against reference pairs.
- [x] The rules in the SPEC §12.3 table, each with positive and negative tests.
- [x] Debounced execution (300 ms), `AbortSignal`, stale-result guard.
- [x] Store `inspector` slice (SPEC §5.1; moved here by P3-D1), with tests that inspector runs never create history entries.
- [x] `InspectorPanel`: grouped by severity; activating an issue selects the node and scrolls it into view.
- [x] Document the future LLM provider boundary in code comments only (`core/inspector/types.ts`). **No LLM code, no key input.**
- [x] E2E: US-11; check for US-12 (no API-key UI or storage).

**Acceptance criteria:** US-11 and US-12 pass; every rule has tests; inspector runs never touch history.

**Verification:** `npm run format:check && npm run lint && npm run typecheck && npm run test:coverage && npm run build && PW_SKIP_BUILD=1 npm run e2e -- --workers=2` (the approved P8 gate).

**Test-first record (red → green, 2026-12-10):**

| Step | Red (before the implementation) | Green |
|---|---|---|
| `contrast` | module missing | 20/20 (after one test-fixture fix: `#0000` is not a schema colour) |
| `rendering` | — written together with `contrast`, which needs it (exception) | 12/12 |
| Base stylesheet heading sizes (amendment) | 7 failed (6 stylesheet, 1 golden) | core 951/951 |
| Rules (12) | module missing | 69/69 in `core/inspector`, first run |
| Provider | module missing | 78/78 |
| Store slice | 7 failed, then 4 (my fixture broke coalescing) | 113/113 in `state` |
| Controller | module missing | 129/129 |
| Panel and tabs | 14 failed | 14/14 (after 3 harness fixes, below) |
| E2E rendering parity | WebKit: `edit/preview/export hl1 font-size: 21px, expected 28px` | 6/6 after the amendment |

- **Exceptions to test-first:** `rendering.ts` (above); the US-12 source scan and the E2E specs were written after the code they test. The source scan was shown to fail on a planted `process.env.NEXT_PUBLIC_API_KEY` line (3 checks failed; file restored, no diff).
- **Mutation check (controller, disposable copies):** removing the store stale guard (2 failed), not setting `failed` (4), not marking a pending run as running (1), scheduling on any store change (7). The first version had three mutually redundant guards (run id, abort flag, disposed flag); each mutant survived alone, so the guard was simplified to one identity check (`current === controller`). Afterwards: guard always true (4 failed), dispose keeping `current` (1), no abort of the previous run (1).
- **Harness fixes, no assertion weakened:** an un-awaited async `act` in the panel test setup; `requestAnimationFrame` not faked by default in Vitest 5 (faked explicitly in that file); `@testing-library/user-event` hangs under fake timers, so Enter/Space activation is asserted in the E2E keyboard test and the component test asserts native `<button type="button">` semantics.

**Evidence**
| Check | Result |
|---|---|
| Rendering parity (`inspector-rendering.spec.ts`) | Every heading level at default size, px and rem sizes, explicit weights, inherited text colour, node and Section backgrounds: computed `font-size` (±0.01px), `font-weight`, `color` and `background-color` equal the inspector's values in edit, preview and export, in all three browsers. Before the amendment the only mismatch was WebKit's default `h1` (21px). |
| Inspector E2E (`inspector.spec.ts`, 6 tests) and parity, with `a11y-smoke` | 72/72 (3 repeats × 3 browsers × 8 tests) |
| Contrast references | Computed independently in a throwaway script (WCAG 2.x formula) before being written into tests: #767676/#fff 4.542, #777777/#fff 4.478, #959595 2.995, #949494 3.033, #fff/#0958d9 6.159, page text #000000e0 on white 16.483 |
| Accessibility | The new tabs failed axe colour contrast (AntD selected blue #1677ff, 4.1:1); fixed with Tabs tokens (#0958d9, 6.2:1), as for the P7 header. Inspector panel: no serious or critical violations. |
| Unit and component (gates 1 and 3) | 1365/1365 in 65 files (+125, +8 files); 97.15% statements, 91.31% branches, 97.08% functions, 98.5% lines; `core/inspector` 100% lines, 86.76% branches. Thresholds unchanged. |
| Format, lint, typecheck, build | pass |
| Dependencies, lockfile, configuration | unchanged against `a61f769` (package.json, lockfile, Vitest, Playwright, ESLint, TypeScript, Next) |
| Full verification, attempt 1 (2 workers) | **exit 1.** Everything passed except one E2E test: 290/291. Firefox `import-export.spec.ts` "a valid file is imported after confirmation…": the confirmation dialog stayed open with "Import" focused; the click was lost. |
| Diagnosis of attempt 1 | Not a P9 regression. That spec alone, Firefox, 30 repeats, 2 workers: **1/90 failed on this tree and 1/90 on `a61f769`** (P8, extracted with `git archive` to the scratchpad, built separately, port 3200), with the same snapshot (dialog open, "Import" focused). A pre-existing intermittent failure, root cause not investigated (out of P9 scope; candidate: a click during the AntD modal's opening animation). No test or code was changed for it. |
| Full verification, attempt 2 (2 workers) | **exit 1**, at the unit stage: 1364/1365. My own `InspectorPanel` test "activating an issue … scrolls it into view" found no `scrollIntoView` call (it had also failed once in an earlier full component run). |
| Fix after attempt 2 | Activation queued the scroll in `requestAnimationFrame`, and under load the faked frame had sometimes not run when the test asserted (why it did not fire is unconfirmed). The frame was unnecessary: the node's canvas element exists whether or not it is selected, so the panel now scrolls synchronously after `select`, and the test no longer fakes or advances frames. Assertions unchanged. Afterwards: 31 full `vitest --coverage` runs, 1 failed early (output not captured, so the test is unknown), then 26 consecutive passes (the last 20 logged). **This overstated stability:** the independent review saw 2 failures in 3 runs on the same tree (finding F1). |
| Full verification, attempt 3 (2 workers, 2026-12-10) | **exit 0** (one run; the independent review could not reproduce it reliably, below). Command as above (2 E2E workers, command-line override only; no `next dev` running). Format, lint and typecheck pass; 1365/1365 unit and component tests in 65 files; 97.15% statements, 91.31% branches, 97.08% functions, 98.5% lines (`core/inspector` 100% lines, `state` 100% lines); build compiled; E2E **291/291** (97 per browser, 0 flaky, 0 retries). |

**Deviations:**
- The heading-size scope amendment (approved), including six new lines in the P8 golden string and the existing base-stylesheet rule-list assertion extended by six entries.
- The `failed` field in the inspector slice (required by the human; SPEC §5.1 updated).
- The right panel's landmark name follows the active tab ("Properties" or "Inspector") instead of D1's "Properties and inspector". Result: **no** existing assertion on the panel's name changed.
- Four existing component tests (`PersistenceBanners.test.tsx` ×3, `Toolbar.test.tsx` ×1) assert that an action leaves the whole store state identical. The background inspector now updates its slice after load and edits, so these tests call a new harness helper, `settleInspector()`, before capturing their baseline. Their assertions are unchanged.
- WebKit E2E specifics: a mouse click does not focus a button on macOS WebKit, so the pointer test asserts focus is not moved into the canvas, and the keyboard test uses Option+Tab on WebKit (Safari's Tab skips buttons by default).
- The inspector axe test is scoped to the right panel: the canvas holds a deliberately low-contrast fixture.

**Findings for later (not fixed in P9):**
- **Pre-existing a11y finding:** axe reports `label-content-name-mismatch` on an Image's canvas select target when the image has no alt text (`aria-label="Image: (empty)"` vs its visible placeholder text). Not seen before because no earlier axe fixture had an Image. Candidate for P10 (NFR-4).
- **Pre-existing intermittent E2E failure:** the Firefox JSON-import confirmation click (above), about 1 in 90 runs on both P8 and P9.

**Independent P9 review (`/phase-review 9`, fresh session, human-run, 2026-12-10).** Verdict **FAIL**.

| ID | Severity | Finding | Remediation (human-approved scope, 2026-12-10) |
|---|---|---|---|
| F1 | High | `npm run test:coverage` failed in 2 of 3 review runs: under full-suite load, full-editor tests in `InspectorPanel.test.tsx` exceeded Vitest's 5 s timeout, and later tests in the file then failed. | **Option A (smaller trees), then the approved per-file timeout.** See below. |
| F2 | Medium | The PLAN evidence overstated the stability of the unit gate. | Corrected in this table and the evidence rows above. |
| F3 | Low | `schedule()` did not supersede the in-flight run: while a debounced run was pending, the old run could still report a failure (`running: false`), or end the run on success if the document had returned to the same reference (edit, undo). | **Fixed, test-first.** Two regression tests failed first (2 red), then `schedule()` aborts and clears the in-flight run (131/131 in `state`). Mutation check: without clearing, 2 tests fail; without aborting, 1 fails. Stale guard, cancellation, manual Run and undo/redo isolation tests unchanged and passing. |
| F4–F6 | Info | Justified lint suppression; `features/inspector` branch coverage 84%; deviations recorded. | No action |

**F1 remediation record (2026-12-10):**
- **Change:** 10 of the 14 tests now render only `InspectorPanel` inside the real `EditorProvider` (store, persistence, inspector controller, rule-based provider, StrictMode). The 4 tests that need the editor keep the full layout: tabs and count (now also the "(0)" count, moved from the empty-state test), tab switching and landmark name, activation with a real canvas scroll, and preview. No assertion was removed or weakened; no timeout, retry or configuration changed. Isolated: panel-only tests take about 25 ms each instead of about 200 ms.
- **Bounded repeat check: failed.** 10 logged `npm run test:coverage` runs: 9 passed (1367/1367), run 10 failed (14/14 tests of the file). In 4 further profiling runs (`--reporter=json`, command line only), 1 failed the same way.
- **Diagnosis:** the first full-editor test of the file timed out (5254 ms, then 5186 ms). The rest of the file then failed within milliseconds, because the timed-out test's `act` was still pending; that cascade is a consequence, not a second cause. The profiling runs show the same cold-start cost in **existing** full-editor component tests: `EditorDndProvider.test.tsx` 7739 ms, `preview.test.tsx` 5472 ms, `EditorShell.test.tsx` 2741–3171 ms. Those files pass only because they set `vi.setConfig({ testTimeout: 15_000 })` (P6/P7). `InspectorPanel.test.tsx` uses the default 5 s.
- The full verification chain was not run at that point, as instructed when verification fails.
- **Approved deviation (human, 2026-12-10):** `InspectorPanel.test.tsx` adopts the existing full-editor convention `vi.setConfig({ testTimeout: 15_000 })` (as in `EditorDndProvider.test.tsx` and `preview.test.tsx`), for this file only. Global configuration, retries, thresholds, assertions, StrictMode and the drag-and-drop wrapper are unchanged.
- **After the timeout change:** 3 consecutive `npm run test:coverage` runs, each **exit 0**, 1367/1367 in 65 files, 97.15% statements, 91.37% branches, 97.08% functions, 98.5% lines.
- **Full verification (2 workers, once, 2026-12-10): exit 0.** Format, lint and typecheck pass; 1367/1367 unit and component tests in 65 files; same coverage (`core/inspector` 100% lines); build compiled; E2E **291/291** (0 flaky, 0 retries). Configuration and dependencies unchanged against `a61f769`.
- **Limitations:** these are passing runs, not a stability guarantee. Over the whole P9 history the unit gate has failed intermittently under load (attempt 2, the review's 2 of 3, the 1 of 10 and 1 of 4 above); the cold-start cost remains and the 15 s budget is headroom, not a fix. The default-worker E2E instability (P8 F1) and the pre-existing Firefox import flake (about 1 in 90) remain unresolved.

**Independent follow-up review (`/phase-review 9`, fresh session, human-run, 2026-12-10).** Verdict **PASS**. F1 (4 full-layout and 10 panel-only tests; the 15 s timeout in `InspectorPanel.test.tsx` only), F2 (documentation) and F3 (`schedule()` supersedes the in-flight run, regression tests at `inspectorController.test.ts:256` and `:275`) verified. No assertion, integration test, global threshold, dependency or configuration was weakened or changed. The approved chain ran once on the current tree, as two calls because a zsh-incompatible exit check in the reviewer's script stopped it after the unit stage (no stage repeated, none failed): format, lint and typecheck pass; 1367/1367 in 65 files; 97.15% statements, 91.37% branches, 97.08% functions, 98.5% lines; build exit 0; E2E (2 workers) **291/291**, exit 0. The earlier failure counts and mutation checks were not reproduced by the reviewer (historical claims).

| ID | Severity | Finding | Resolution (human-approved, 2026-12-10) |
|---|---|---|---|
| R1 | Low | SPEC §12.2 said only that *starting* a run aborts the previous one, not that scheduling a run (the F3 behaviour) already supersedes the in-flight run. | **Resolved, documentation only:** SPEC §12.2 "Runs race safely" now uses the reviewer's wording. No implementation, test, acceptance criterion, dependency or configuration changed; tests were not rerun for this edit. |
| R2 | Info | The 15 s budget is headroom; one passing run is not a stability guarantee. | No action (recorded under Limitations). |
| R3 | Info | The justified `react-hooks/set-state-in-effect` suppression in `EditorProvider.tsx` (F4). | No action. |

**Manual browser review (human, 2026-12-10):** passed.

**Final approval (human, 2026-12-10):** Phase 9 approved. This includes P9-D1 to D8 and the refinements (D2′, D3′, D3″, D7′, D8′), the failed-manual-Run requirement, the heading-size amendment (SPEC §10.3), the F1–F3 remediation with the per-file 15 s timeout in `InspectorPanel.test.tsx`, and the R1 SPEC wording. Still open: the limitations above (unit-gate headroom, default-worker E2E instability, the Firefox import flake), the pre-existing Image select-target axe finding (P10 candidate), and the earlier deferrals (E1, P8 F4/N3, P7 F4/F5).

**Review checkpoint:** done. Independent review FAIL, remediation, follow-up review PASS (R1 resolved), manual browser review passed, human approval 2026-12-10. The commit needs separate approval.

---

## P10 — Hardening: E2E, accessibility, performance, cross-browser
**Goal:** Prove every NFR with evidence.
**Delivers:** NFR-1 – NFR-12. **SPEC:** §13, §14.

**Approved decisions (human, 2026-12-10: plan revision 2, D1–D11 including D9 Option A):**
- **P10-D1, latency measurement (NFR-1/2).**
  - Instrumented in the test only (`addInitScript`); no production code.
  - Start: a capture-phase listener on the triggering event (`input` for edits, `keydown` for the undo/redo shortcuts).
  - End: the expected DOM change is verified, then `requestAnimationFrame` + `MessageChannel`. This is a **next-paint approximation**, not proof that pixels were presented.
  - A missing DOM change fails the test.
  - Chromium Event Timing (`PerformanceEventTiming.duration`) is reported alongside for comparison. In other browsers it is reported only where the runtime supports it. Unavailable or incomplete samples are reported as such.
- **P10-D2, sampling.**
  - 200-node seeded fixture (20 Sections × 9 leaves), schema-validated by a unit test.
  - NFR-1: 5 warm-up + 50 measured edits, alternating two fields.
  - NFR-2: fill 110 edits with move down/up; then 5 + 50 undos and 5 + 50 redos. The measured undos start at depth 95.
  - The 100-step depth is verified **after** the measured series, on the same page.
  - Statistics (p50, nearest-rank p95, max, n) are reported both with and without warm-up. p95 < 50 ms is asserted on the measured samples. Thresholds are unchanged.
- **P10-D3, execution.**
  - `perf.spec.ts` runs with its real assertions in the 2-worker gate.
  - The evidence comes from one isolated run: `PW_SKIP_BUILD=1 npx playwright test tests/e2e/perf.spec.ts tests/e2e/a11y.spec.ts --workers=1`.
  - A confirmation run happens only after a failure or a result within 10% of a threshold, with the reason given.
  - A parallel-run threshold failure is investigated and reported, never excluded.
- **P10-D4, LCP (NFR-3).**
  - 10 cold loads per scenario (empty storage and the 200-node document).
  - Support is checked at runtime. Unsupported means **unverified** for that browser, never passed.
  - Every sample must be < 2.5 s; p75 is reported separately.
- **P10-D5, no-network (NFR-11).**
  - Controlled fixture without external resources; requests are observed only (no routing, blocking or suppression).
  - Requests are classified as app-generated or user-configured (exactly a document Image `src`). Assertion: 0 app-generated requests after load and 0 to other origins.
  - A separate test with an `https://example.invalid/…` Image checks that it is the only outside request and that the export still contains that `src`.
- **P10-D6:** NFR-6 is **partially verified** locally (pinned browser builds). Current-version evidence comes from P11 Linux CI; Q4 moves to P11. No Playwright upgrade.
- **P10-D7:** one shared Image description helper is used by the canvas placeholder text and the select-target name, so the accessible name always contains the visible text (WCAG 2.5.3).
- **P10-D8, investigation budgets.**
  - Firefox import flake: 90 targeted repeats first. If it does not reproduce, ask before extending to 270.
  - Default workers: one 4-worker and one 2-worker run on the same build. Any further run needs a stated reason and approval, up to 6 in total.
  - No stability claims from passing streaks, and no root-cause claims from correlation alone.
- **P10-D9 (Option A):** SPEC §13 E10 is an existing defect. The canvas `ImageRenderer` falls back to the placeholder (with the alt text) when a safe URL fails to load. Test-first; it recovers when `src` changes, and stale error events cannot affect the new image. HTML export unchanged.
- **P10-D10:** `a11y-smoke.spec.ts` is kept unchanged; the full NFR-4 matrix goes in `a11y.spec.ts`.
- **P10-D11:** the shared axe helper goes in `tests/e2e/fixtures.ts` and is used only by new specs.
- **Unchanged throughout:** the 2-worker gate, configuration, dependencies, schemas, HTML export output, thresholds and assertions. E1 stays deferred.

**Tasks** (status at implementation closeout, 2026-12-10; awaiting human review)
- [x] Complete the E2E suite (US-1 … US-12) on chromium, firefox and webkit. 118 tests per browser, 354 in total (was 97 and 291).
- [x] Keyboard-only journey test (NFR-5): `tests/e2e/keyboard-journey.spec.ts`.
- [x] axe on the editor (edit and preview) and on the exported HTML (NFR-4): `tests/e2e/a11y.spec.ts`.
- [x] Performance harness with a seeded 200-node fixture (NFR-1 – NFR-3): `tests/e2e/perf.spec.ts` and `src/core/__fixtures__/perfDocument.ts`.
- [x] No-network assertion during the core journey (NFR-11): `tests/e2e/no-network.spec.ts`.
- [x] Edge-case sweep: SPEC §13 traceability (below). Gaps closed by `tests/e2e/edge-cases.spec.ts` (E9 on the canvas, E10).
- [x] Fix any findings (red/green table below). No threshold was lowered.
- [x] `README.md` updated.
- [x] Deferred P7 F4/F5, P8 F4/N3 and the P6 gaps are covered; `EditorLayout.tsx:66` is awaiting your disposition.

**Findings and fixes** (red, then green; every fix test-first)
| # | Finding | Red evidence | Fix | Green / mutation check |
|---|---|---|---|---|
| F1 | NFR-1/2 **failed** on the baseline in all browsers. Isolated edit p95: Chromium 52.9 ms, Firefox 85 ms, WebKit 71 ms. Cause: `Canvas` and `EditorDndProvider` subscribed to `present`, and `NodeFrame` was not memoised, so every edit re-rendered all 200 frames and drag handles (Chromium CPU profile: AntD Button, Tooltip and cssinjs). | `renderScope.test.tsx`: 2 of 3 failed (every handle re-rendered) | `NodeFrame` is wrapped in `memo`; `EditorDndProvider` reads `present` only while a drag preview exists. Approved by the human. | 3/3 pass. Removing the memo fails 2; an always-on subscription fails 2. |
| F2 | axe `label-content-name-mismatch` (serious, WCAG 2.5.3): Image select target named "Image: (empty)", but the visible text is "Image: no image set". It also fails for long alt text, and for **headings longer than 40 characters** (new in P10). | `a11y.spec` failed (h2, i1, i2); `nodeLabel.test` 7 failed | `imageDescription` (shared with the placeholder) and `selectTargetName` (full visible text) in `nodeLabel.ts`, used by `NodeFrame` (D7) | Unit tests and a11y.spec pass in all 3 browsers |
| F3 | SPEC §13 E10: a safe but broken image URL showed the browser's broken-image icon | `renderers.test` 1 failed; `edge-cases` E10 failed | `ImageRenderer` falls back to the placeholder on `error`. The failure is remembered per URL and reset when `src` changes, and `<img key={src}>` stops stale events (D9-A). Export unchanged. | 3 tests pass. Removing the reset fails "recovers"; removing the key fails "late error". |
| F4 | axe `label-title-only` (serious) on the Desktop/Tablet/Mobile radios while their tooltip is open: AntD adds `aria-describedby`, and an icon-only label then counts as no label | `a11y.spec` preview test failed (Chromium) | `aria-label` on each `Radio.Button` (`BreakpointSelector.tsx`) | a11y.spec passes in all 3 browsers |
| F5 | Test race in the new keyboard journey, Firefox (gate run 1): the next arrow key was pressed before rc-menu's deferred focus move landed, so the menu wrapped and exported JSON instead of HTML | Gate run 1 failed | Test only: each key waits for focus before the next | Passed 15/15 (5 repeats × 3 browsers) and in gate run 2. This is evidence for the fix, not a stability claim. |

Test-only adjustments forced by F2: `InspectorPanel.test.tsx` now expects "Image: no image set" (was "Image: (empty)"), and `no-network.spec` uses `getByRole('textbox', { name: 'Alt text' })` because "no alt text" now appears in other names. The tests added for P7 F4/F5, P8 F4a and N3 passed on their first run: they add coverage and did not expose defects.

**Approved-gate attempts** (gate unchanged: `npm run format:check && npm run lint && npm run typecheck && npm run test:coverage && npm run build && PW_SKIP_BUILD=1 npm run e2e -- --workers=2`)
| Run | Result | Details |
|---|---|---|
| T0 baseline (`c2843d2`) | ✅ EXIT 0 | 1367 unit tests; E2E 291/291 in 3.6 min |
| P10 gate 1 | ❌ EXIT 1 (467 s) | 1433/1433 unit tests; coverage met; E2E 352 passed, 2 failed: Firefox perf NFR-1 p95 51 ms (threshold < 50), and F5 (keyboard-journey race, then fixed) |
| P10 gate 2 (rerun, human decision) | ❌ EXIT 1 (575 s) | E2E 350 passed, 4 failed: perf under load (Chromium undo p95 54.5 ms and redo 59.2 ms; Firefox edit p95 50 ms; WebKit undo p95 87 ms), and the **Firefox import flake reproduced** (`import-export.spec.ts:19`: the dialog stays open with "Import" focused, the same symptom as P8/P9) |

**Isolated evidence run** (D3): `PW_SKIP_BUILD=1 npx playwright test tests/e2e/perf.spec.ts tests/e2e/a11y.spec.ts --workers=1`. Result: ✅ 39/39, EXIT 0, 280 s. No Chromium confirmation run was needed: the result was not within 10% of the threshold.

**Performance detail** (isolated run; p95 by nearest rank; 50 measured samples after 5 warm-ups; values in ms)
| Browser | Edit p95 (incl. warm-up) | Undo p95 | Redo p95 | Event Timing (edit / undo / redo p95; entries ≥ 16 ms) | LCP max: empty / 200 nodes (p75) |
|---|---|---|---|---|---|
| Chromium 143 | 24.0 (27.6) | 31.5 | 31.8 | **56** (49/50) / 32 / 32 | 280 / 392 (272 / 388) |
| Firefox 144 | 23 (34) | 25 | 32 | 24 (50/50) / 24 / 32 | 315 / 491 (293 / 483) |
| WebKit 2140 | 40 (40) | 38 | 46 | unsupported | **LCP unsupported**: FCP max 15 / 38, `loadEventEnd` max 102 / 147 |

- **Method limits (D1):** the approximation ends at rAF + MessageChannel after the DOM change is verified. It does not prove presentation.
- **Chromium Event Timing caveat:** Event Timing includes presentation. For edits it reads about 16–32 ms above the approximation, and its p95 is **56 ms > 50 ms**. Undo/redo Event Timing is within the threshold.
- **History depth:** the 100-entry cap was verified after the measured series in every run.
- **Load sensitivity:** under the 2-worker gate, p95 rose to 44.8–87 ms. The results vary from run to run.

**NFR evidence** (2026-12-10; base `c2843d2` plus the uncommitted P10 changes; macOS 13, 8 cores, 8 GB, Node 24, Playwright 1.57.0 with pinned browsers; production build)
| NFR | Measured value | Status | Date / environment |
|---|---|---|---|
| NFR-1 | Isolated edit p95: Chromium 24.0 / Firefox 23 / WebKit 40 ms. Gate runs: Firefox 51 and 50 ms ❌. Chromium Event Timing p95 56 ms. | **partially verified**: passes on the isolated run; fails under gate load; Event Timing caveat | 2026-12-10, local, as above |
| NFR-2 | Isolated undo/redo p95: Chromium 31.5/31.8, Firefox 25/32, WebKit 38/46 ms; depth 100 verified. Gate run 2: Chromium 54.5/59.2 ❌, WebKit undo 87 ❌. | **partially verified**: passes on the isolated run; fails under gate load | same |
| NFR-3 | LCP max: Chromium 280/392 ms, Firefox 315/491 ms (10 cold loads per scenario). WebKit has no LCP. | **partially verified**: WebKit unverified | same |
| NFR-4 | 0 serious/critical axe violations on the full matrix (edit, selection per type, Inspector, overlays, banners, preview ×3, exported HTML) in 3 browsers. F2 and F4 fixed. | **passed** (automated scope; manual review pending) | same |
| NFR-5 | Keyboard-only journey (add → edit → keyboard drag and move → undo/redo → preview → export HTML/JSON) passes in 3 browsers. AntD Export menu: ArrowDown does not enter the open menu (Tab does). | **passed**, with the Export-menu deviation awaiting disposition | same |
| NFR-6 | Gate run 1: 352/354; gate run 2: 350/354. Failures: perf under load and the Firefox import flake. Pinned browsers only. | **failed** locally; current-version evidence is P11 CI (D6) | same |
| NFR-7 | 97.21% statements, 91.58% branches, 97.40% functions, 98.56% lines. `core` thresholds enforced and met. | **passed** | same |
| NFR-8 | Security suite passes, including the P8 F4a style and layout payloads | **passed** | same |
| NFR-9 | §9.3 pipeline failure-path unit tests and persistence E2E pass. The banners are also axe-clean. | **passed** | same |
| NFR-10 | ESLint boundary rule (0 errors); exhaustive `Record<ComponentType, …>` | **passed** | same |
| NFR-11 | `no-network.spec`: 0 app-generated requests after load and 0 to other origins in 3 browsers. A user image URL is the only outside request, and the export keeps it. 0 `NEXT_PUBLIC_` uses in code or `.next/static`; `noClientSecrets` test passes. | **passed** | same |
| NFR-12 | `format:check`, `lint` (0 warnings) and `typecheck` pass | **passed** | same |

**Investigations (D8)**
- **T2, Firefox import flake:**
  - Stage 1: 90/90 passed (`--repeat-each=90 --workers=2`).
  - Human decision: stop at 90.
  - It then **reproduced once in P10 gate run 2**, with the identical symptom. No trace was captured.
  - **Unresolved**: root cause unknown, no code change.
- **T3, default workers** (same build):
  - 4 workers: 291/291 in 203 s, swap 5.0 → 6.1 GB (total swap grew 6 → 7 GB).
  - 2 workers: 291/291 in 226 s, peak swap 6.0 GB.
  - The instability was **not observed**, so no expansion was run. The memory figures are only consistent with resource pressure, not proof.

**SPEC §13 traceability:**
- **By ID in test names:** E1–E4, E6, E9 (unit), E17, E18, E21.
- **By topic:**
  - E5: placement, pipeline, `drag-drop.spec`
  - E7: `EditorDndProvider.test`
  - E8: `useEditorShortcuts.test`
  - E11: `rules.test`, `PropertiesPanel.test`, `html-export.spec`
  - E12: pipeline and invariant tests
  - E13: `startup.test`, `persistence.spec`
  - E14: `startup`, `storage` and `persistenceController` tests
  - E15: `storage`, `localStorageAdapter`, `PersistenceBanners`
  - E16: `persistence.spec`, `PersistenceBanners`
  - E19: `useEditorShortcuts` `isComposing`
  - E20: `serializeHtml.test` `<title></title>`
  - E22: `EditorProvider.test` "loads after mount"
- **Added in P10:** E9 on the canvas and E10 (`edge-cases.spec`, `renderers.test`).

**US traceability:**
- US-1 … US-12 keep their existing specs.
- New: the keyboard journey covers US-1/2/3/5/6/7/9/10 by keyboard; `drag-drop-gaps.spec` covers the P6 gaps.
- **Tab during a keyboard drag:** the drag ends, the document is unchanged, no history entry is added, and the UI returns to idle. This matches SPEC.

**Deviations from the approved plan**
1. Production changes beyond D7/D9:
   - F1 (approved separately)
   - `selectTargetName` for long headings (F2)
   - the `BreakpointSelector` `aria-label` (F4)
2. The fixture is in `src/core/__fixtures__/`, not `tests/e2e/`, so the Vitest include globs needed no change.
3. The P6 gaps are in a new `drag-drop-gaps.spec.ts`, not in `drag-drop.spec.ts`.
4. The perf tests set per-test timeouts of 120/180 s for their sample counts. These are not stability workarounds.
5. The P8 F4b canvas/export parity check with a local Image is covered by `a11y.spec`'s routed-PNG export test (the URL is kept). There is no separate pixel-parity spec.

**Risk reassessment (T11, `npm view`, read-only):**
- **R2 unchanged:** `eslint-plugin-react` 7.37.5, `eslint-plugin-import` 2.32.0 and `eslint-plugin-jsx-a11y` 6.10.2 still cap at ESLint 9 (latest ESLint 10.16.0).
- **R4 unchanged:** `typescript-eslint` 8.75.0 requires TypeScript < 6.1 (latest 7.0.2).
- **R1 unchanged:** latest Playwright is 1.65.2; the pin to 1.57.0 stays.
- No installs.

**Awaiting human disposition before P10 can be marked Done**
1. NFR-1/2 fail under the 2-worker gate load in both P10 gate runs, so the approved gate is red on this machine with perf included.
2. The Chromium Event Timing edit p95 is 56 ms (> 50).
3. NFR-3 WebKit is unverified (no LCP).
4. NFR-6 failed locally, and the browsers are pinned.
5. The Firefox import flake is unresolved (it reproduced in gate run 2).
6. Default-worker instability was not observed (2 runs).
7. The AntD Export menu's ArrowDown behaviour deviates from the APG menu-button pattern.
8. `EditorLayout.tsx:66` is unreachable defensive code and is left uncovered.

The tables above are the historical record of the first P10 implementation (2026-12-10) and are kept unchanged. The follow-up below supersedes their status where it says so.

### P10 follow-up (2026-12-11), after the independent review
**Human dispositions (2026-12-11), on review findings R1–R11:**
- **R1/R3 approved in principle:** split the gate into a functional E2E stage and a mandatory, isolated single-worker performance stage. Thresholds are unchanged and no perf test is skipped. Investigate the Chromium Event Timing result. NFR-1 is **not** declared met on the D1 approximation alone.
- **R2:** bounded investigation of the Firefox import flake, with a minimal evidence-based fix.
- **Accepted as documented limitations:** WebKit has no LCP (NFR-3 stays unverified there, never "passed"); the Export menu's ArrowDown deviation (the keyboard journey completes with Tab and Enter/Space); `EditorLayout.tsx:66` uncovered.
- **Approved:** the F2 long-heading change and the F4 breakpoint-radio `aria-label`.
- **Optional follow-ups, no action:** R9, R10, R11.
- **Docs (R4, R5, R7, R8):** targeted corrections approved.

**Gate change (approved in principle; exact form for review).**
- `perf.spec.ts` is tagged `@perf` (one `describe`; nothing else in the spec changed).
- New scripts: `e2e:functional` = `playwright test --grep-invert @perf`; `e2e:perf` = `playwright test --grep @perf --workers=1`.
- `npm run e2e` runs both stages in order, and `npm run verify` ends with `e2e:functional` → `e2e:perf`.
- The local gate is now `npm run format:check && npm run lint && npm run typecheck && npm run test:coverage && npm run build && PW_SKIP_BUILD=1 npm run e2e:functional -- --workers=2 && PW_SKIP_BUILD=1 npm run e2e:perf`.
- Coverage: 342 functional + 12 perf = 354, the same set as before (`--list` checked), so every test is in exactly one stage.
- **Rationale:** the latency assertions measure the app, not the test runner. In parallel runs, the other workers competing for 8 cores and 8 GB pushed p95 to 50–87 ms (gate runs 1 and 2), while isolated runs passed. Running perf alone, after the functional suite, keeps the assertions mandatory and unchanged.
- **Open for P11:** `playwright.config.ts` sets `retries: 2` on CI. A perf failure that passes on retry is reported as flaky with exit 0, so P11 needs a decision on perf retries in CI.

**Findings and fixes (follow-up; test-first)**
| # | Finding | Red evidence | Fix | Green / mutation check |
|---|---|---|---|---|
| F6 | Chromium Event Timing (diagnostic, scratch harness, 200 nodes) showed ~14 ms of synchronous **processing** per keystroke, even on a 2-node page (p50 13.6 / p95 17.4 ms). A React commit trace showed every edit re-rendered the **whole Properties panel**: all 19 field editors with their AntD controls. The cause: `PropertiesPanel` selected the whole node, and each `useFieldEditor` subscribed to the whole document. | New `properties/renderScope.test.tsx`: 4/4 failed (every field re-rendered) | `PropertiesPanel` selects only the node's id and type. `useFieldEditor` subscribes to its own value, compared structurally (`deepEqual`, the snapshot cached per field), and to the whole document only while a draft exists, so R3 draft discarding is unchanged. `LengthInput` is memoised. No lint suppression. | 4/4 pass; the R3 draft tests are unchanged and pass. Mutations: always subscribing to the document fails 4; no structural cache fails 3; the panel selecting the whole node fails 3; un-memoised `LengthInput` fails 1. Diagnostic after the fix: processing p50 4.3 / p95 5.8 ms. |
| F7 | Firefox import flake (R2). AntD dialogs open in phases: for ~45 ms ("prepare"/"start") the dialog is invisible but **static at its final position**. Then the zoom animation scales it from ~0.2. Playwright's stability and hit checks can pass in the static phase. If the zoom starts before the click arrives, the click lands on `.ant-modal-wrap` and the dialog stays open. | Frame-by-frame geometry in Firefox (button at x 1070/w 74 for 4 frames, then x 982/w 15 when the zoom starts). Clicking the measured point just after the zoom starts: **5/5 dialogs stayed open**. Not reproduced by 100 stress repeats (190 targeted repeats in total). | Test only: `openedDialog()` in `fixtures.ts` waits until the `role="dialog"` element no longer has its `ant-zoom*` motion classes, which is a state, not a sleep. Used for the import confirmation and for the same pattern in `persistence.spec.ts:72` (preventive; never observed failing). No product change: a user cannot click an invisible button within that ~50 ms. | Both specs pass in 3 browsers (21/21) and in the gate. Root cause: the **mechanism is reproduced, not observed in the original failing run**. There was no trace of that run, and its snapshot showed "Import" focused, whereas the reproduction focused the dialog wrapper. A lost click that lands on a non-focusable part of the dialog would give the recorded focus; that is consistent with the record but unproven. |

**Chromium Event Timing investigation (R3)**, diagnostics in the scratchpad; no repository code beyond F6:
- **Before F6** (diagnostic harness, 200 nodes, continuous Text typing, medians): Event Timing ≈ 0.1 ms input delay + 13.6 ms handler processing + 9.5 ms presentation delay (duration p50 24 ms). *Corrected 2026-12-11: previously stated as "≈ 3 ms input delay + 14 ms processing".*
- **After F6, padding edits** (`perf.spec.ts`, Chromium, 25 padding edits per run): no Event Timing entry ≥ 16 ms in **3 of 4** runs with the fix (the gate perf stage and both A/B runs: 0/25 each). The exception was a standalone Chromium rerun right after the gate, with 5+ GB of swap in use: **21/25 entries ≥ 16 ms, p50 24 / p95 56 / max 64 ms** (approximation p95 36.2 ms). The same run's text edits: 23/25 entries, Event Timing p95 64 ms; overall edit approximation p95 40.2 ms. *Corrected 2026-12-11: previously stated as "4 of 4 harness runs".*
- **Text edits stay at p95 56–64 ms** in the harness, in both arms of an A/B on the same build and machine state (pre-fix 56–64, with fix 64).
- **Breakdown of text edits:** processing p50 3.3 / p95 4.9 ms, **presentation delay p50 55 / p95 69 ms**.
- **No Long Animation Frame (≥ 50 ms) overlaps any slow text edit,** so the main thread is idle during the delay.
- **Only when alternating:** the delay appears only when text edits alternate with padding edits, which change the heading's height and shift the 200 nodes below it. Typing text alone with the same focus+End steps gives p50 16 / p95 24 ms.
- **Environment floor:** a control `<input>` with no app handlers shows 16–32 ms of presentation delay in this headless Chromium.
- **Conclusion:** the remaining excess is after the main thread (compositor, raster or presentation in headless Chromium, on a machine using 5.1–5.3 of 6 GB swap). **The root cause is not established.** Going further needs GPU/raster tracing; it was stopped at this bound as instructed. No architectural change was made.

**A/B, Chromium NFR-1** (`perf.spec.ts`, property-edit test only, 2 runs per arm, same machine state):
| Arm | Edit approx p95 (runs 1, 2) | Event Timing p95 (runs 1, 2) | Padding Event Timing (entries ≥ 16 ms) |
|---|---|---|---|
| Pre-fix (HEAD versions of the 3 files) | 47.7, 22.2 ms | 72, 56 ms | 8/25 and 25/25, p95 72 and 48 ms |
| F6 fix | 40.7, 40.6 ms | 64, 64 ms | 0/25, 0/25 |

The approximation has a large run-to-run variance on this machine (22–48 ms for the same code). This is not a stability claim either way.

**Gate run, follow-up** (2026-12-11, base `c2843d2` plus the uncommitted P10 changes and this follow-up; macOS 13, 8 cores, 8 GB, swap 5+ GB used; Node 24; Playwright 1.57.0 with pinned browsers): the gate command above, run once.
| Stage | Result |
|---|---|
| `format:check`, `lint`, `typecheck` | ✅ pass |
| `test:coverage` | ✅ 69 files, 1437/1437; statements 97.23%, branches 91.65%, functions 97.42%, lines 98.57%; thresholds met |
| `build` | ✅ |
| `e2e:functional --workers=2` | ✅ **342/342** in 5.9 min (Chromium, Firefox, WebKit; includes the a11y, keyboard-journey, no-network, edge-case and security-related specs) |
| `e2e:perf` (1 worker) | ✅ **12/12** in 2.0 min |
| Whole chain | ✅ **EXIT 0**, 535 s |

**Performance detail, follow-up gate perf stage** (p95, nearest rank, 50 measured after 5 warm-ups; ms)
| Browser | Edit approx (text / padding) | Edit Event Timing | Undo / redo approx | Undo / redo Event Timing | LCP max: empty / 200 nodes |
|---|---|---|---|---|---|
| Chromium 143 | **40.0** (40.1 / 30.7) | **64** (text 25/25 entries, p95 64; padding 0/25 ≥ 16) | 14.9 / 27.8 | 32 / 32 | 280 / 392 |
| Firefox 144 | **11** (10 / 12) | < 16 (1/50 entries ≥ 16, at 16) | 21 / 25 | 16 / 24 (17 and 18 of 50 entries) | 326 / 529 |
| WebKit | **38** | unsupported | 46 / 46; confirmation run (D3, within 10%): **44 / 44** | unsupported | **LCP unsupported**; FCP max 14 / 15, `loadEventEnd` max 95 / 106 |

**Updated NFR status (follow-up; supersedes the rows above where different)**
| NFR | Status | Basis |
|---|---|---|
| NFR-1 | **not met in Chromium by Event Timing** (p95 64 ms, above the 50 ms target); met by both methods in Firefox; WebKit approximation only (38 ms; Event Timing unsupported). **Accepted known limitation (human, 2026-12-11); not satisfied.** | Follow-up gate perf stage and A/B. Under the approved PRD rule (both measures must pass where Event Timing is supported), NFR-1 is **not verified** overall. Root cause of the Chromium presentation delay unknown; re-measure in P11. |
| NFR-2 | **met** by both methods in Chromium and Firefox; WebKit approximation only (46/46 in the gate stage, 44/44 on confirmation, thin margin) | Follow-up gate perf stage, then a confirmation run |
| NFR-3 | Chromium and Firefox **met** (max 392 and 529 ms); WebKit **unverified** (accepted limitation) | Follow-up gate perf stage |
| NFR-4 | **passed** (automated scope) | `a11y.spec` in the functional stage, 3 browsers |
| NFR-5 | **passed**, with the accepted Export-menu ArrowDown deviation | `keyboard-journey.spec`, 3 browsers |
| NFR-6 | **passed locally on pinned browsers** in 1 run (354/354 across the two stages); current-version evidence is P11 CI (D6). One passing run is not a stability claim. | Follow-up gate |
| NFR-7 | **passed** (98.57% lines, 91.65% branches) | Follow-up gate |
| NFR-8 | **passed** | Security suite in `test:coverage` |
| NFR-9 | **passed** | Unit failure paths; persistence E2E |
| NFR-10 | **passed** | Lint, 0 errors |
| NFR-11 | **passed** | `no-network.spec`, 3 browsers |
| NFR-12 | **passed** | Format, lint, typecheck |

**Human decisions on the follow-up (2026-12-11, round 2)**
1. **Chromium NFR-1 is an accepted known limitation. It is not a successful verification.**
   - The target is unchanged (p95 < 50 ms).
   - Chromium's Event Timing result (p95 64 ms for text edits) **exceeds** it, and NFR-1 is **not classified as satisfied**.
   - The approximation (40 ms) and Event Timing (64 ms) remain separate measurements.
   - The remaining presentation delay has an **unknown** root cause.
   - GPU/raster tracing is deferred as optional future work.
   - Performance is re-measured in P11 on the CI or deployment environment.
2. **Measurement rule approved:** the PRD NFR-1/NFR-2 clarification stands. Both the approximation and Event Timing must meet the threshold wherever Event Timing is supported. Thresholds are unchanged. Unsupported measurements (WebKit Event Timing and LCP) are reported as unsupported, never as passed.
3. **AGENTS.md:** the §4 commands-table update is approved, limited to documenting the approved verification scripts (checked: the diff touches only the `e2e` and `verify` rows and adds the `e2e:functional` and `e2e:perf` rows).
4. **CI performance policy for P11** is recorded in the P11 tasks. Not implemented in P10.
5. **F7 is accepted** as an evidence-supported test synchronization improvement. The original failure's exact root cause stays uncertain: its mechanism was reproduced, not the original failure itself, and the flake is not claimed to be permanently eliminated.

**Acceptance criteria:** Every NFR row in the evidence table has a recorded measured value and status.

**Verification:** `npm run verify` (functional stage, then the `@perf` stage). Local gate: the command under "Gate change" above.

**Manual browser review (human, 2026-12-11):** completed by the human. No individual check results or per-browser details were provided, so none are recorded as passed here; the proposed checklist from the review preparation is not evidence on its own. *Per-check results can be added if the human supplies them.*

**Final acceptance (human, 2026-12-11):** Phase 10 is accepted as complete, including the approved deviations and these documented limitations:
- **Chromium NFR-1 stays unmet** against the original 50 ms target: Event Timing p95 64 ms for text edits. It is an accepted known limitation, not a verification, and its root cause is unknown.
- WebKit Event Timing and LCP are unsupported, so WebKit NFR-1/2 are checked by the approximation only and NFR-3 is unverified there.
- All measurements are local, on pinned browsers.
- The Export-menu ArrowDown deviation.
- `EditorLayout.tsx:66` is uncovered.
- The F7 root-cause uncertainty.

P11 keeps the performance re-measurement and the zero-retry, single-worker CI performance policy. Final deliverables include `README.md` (the Phase 10 measurements, the Performance & Engineering Quality section and the limitations) and `docs/PERFORMANCE.md` (the performance case study). The final gate evidence is the 2026-12-11 follow-up run (exit 0); later changes were documentation only, so it was not re-run.

**Review checkpoint:** done. Independent review BLOCKED (R1–R2 High), follow-up work, two documentation-correction rounds, manual browser review completed, human acceptance 2026-12-11. Commit approved by the human: "Complete Phase 10 hardening, performance optimization and verification" (not pushed).

---

## P11 — Deployment and demonstration
**Goal:** A public, verified deployment and an honest report on the engineering process.
**Delivers:** production readiness, the learning report, measured AI productivity.

**Tasks** (each external action needs **explicit approval** first)
- [x] Production build verification: `npm run build` with no warnings treated as errors; bundle size noted.
- [x] GitHub:
  - create the repository, push and protect `main` (approval)
  - GitHub Actions CI running `format:check`, `lint`, `typecheck`, `test:coverage`, `build`, and E2E on 3 browsers, with Playwright reports as artifacts
- [x] Vercel deployment from GitHub (approval). Confirm the deployed app makes no network calls beyond its own assets.
- [x] Re-run the NFR-1 – NFR-4 measurements against the deployed URL, and in CI, and record them. Chromium NFR-1 is an accepted known limitation from P10 (Event Timing p95 64 ms, root cause unknown): re-measure it, and report it as not satisfied unless both measures pass.
- [x] **CI performance policy (human decision, 2026-12-11):**
  - Functional E2E (`e2e:functional`) may keep the planned retry policy.
  - Performance tests (`e2e:perf`) run in isolation with **one worker and zero retries** (for example `--retries=0`, overriding `retries: 2` on CI), so a performance failure stays visible and is never reported as flaky-but-passing.
  - Both stages are mandatory CI steps.
- [ ] Optional future work (deferred from P10, deferred again by the human 2026-12-11): GPU/raster tracing of the Chromium text-edit presentation delay.
- [x] `docs/learning-report.md`, which summarises:
  - architecture outcomes
  - the AI workflow
  - the ADR retrospective
  - lessons
  - **AI productivity measured from the logged per-phase data** (no claims without data)
- [x] Demo script (5–7 min, `docs/demo-script.md`): build a page → style → reorder by drag and keyboard → undo/redo → preview breakpoints → inspector fixes → export HTML → reload persistence → show tests and CI.

**Acceptance criteria:** CI is green on `main`; the deployed URL works; the report cites measured data only.

**Verification:** CI run link; deployed URL; `npm run verify` locally

**Decisions (human, 2026-12-11)**
- **P11-D1, Playwright (ADR-013):** the lockfile keeps 1.57.0 for macOS 13. CI installs a pinned newer version without saving it, and a CI step fails if the manifest or lockfile changed. First 1.65.2; then **1.64.1** after Firefox 159 crashed pages in CI (upstream microsoft/playwright#43967).
- **P11-D2, pushes and commits:** a fast-forward push of P10, then scoped P11 commits on `main` before protection. After protection, changes go through pull requests.
- **P11-D3, branch protection on `main`:** required checks `verify` and `performance` (strict, run on the latest `main`), pull requests with 0 approvals, applied to admins, force pushes and deletion blocked. Applied after the first green run and read back from the API.
- **P11-D4, Vercel:** a Hobby account, imported by the human from GitHub; project `visual-website-builder`; production branch `main`; default domain; no CLI, custom domain or paid services.
- **P11-D5, deployed-site verification:** `PLAYWRIGHT_BASE_URL` (validated: absolute http(s), no credentials) points the suite at a deployment and starts no local server. Unset, nothing changes.
- **P11-D6, build warnings:** CI fails on any warning line in `next build`, except exactly Next's "No build cache found" notice. CI caches `.next/cache`, and Next telemetry is off in CI.
- **P11-D7, limitations accepted for delivery:** Chromium NFR-1 and the CI Chromium NFR-2 (undo) finding are accepted as documented limitations, **not passes**. GPU/raster tracing stays optional future work.
- **P11-D8, further limitations accepted (human, 2026-12-11):** four more findings are accepted as documented limitations for delivery, **not passes**:
  - Chromium undo Event Timing on the deployment (64 ms);
  - Chromium undo and redo Event Timing in the P11 local run (56 and 64 ms);
  - WebKit undo on the deployment (55 ms, approximation);
  - Firefox edit Event Timing on the deployment (80 ms).
  The conservative p95 reading (over the reported entries) and the both-measures rule stay. Thresholds, assertions and methodology are unchanged.
- **P11-D9, README screenshots (human request, 2026-12-11):** the screenshots predated the Inspector, so all six were re-captured from the production deployment, and `inspector.png` was added. No mockups and no application code changes.

**Evidence** (2026-12-11)

| Check | Result |
|---|---|
| Push of P10 | `c2843d2..5d8ac07`, fast-forward |
| CI run 1, [48625980480](https://github.com/hasannayeeem/visual-website-builder/actions/runs/48625980480) (`d4b71ed`) | ❌ `verify` failed at the build-warning step on Next's "No build cache found" notice. Format, lint, typecheck and 1,437 unit tests passed; coverage 98.57% lines, 91.65% branches, 97.42% functions, 97.23% statements. `performance` skipped. → P11-D6 |
| CI run 2, [48626973030](https://github.com/hasannayeeem/visual-website-builder/actions/runs/48626973030) (`c62c34e`, Playwright 1.65.2) | ❌ Build clean. Functional E2E: 314 passed, 27 failed, 1 flaky. Every failure is Firefox 159 "Page crashed", on all 3 attempts (81 crashed attempts). Chromium 114/114; WebKit 114/114, with `import-export:6` passing on retry. → P11-D1 (1.64.1) |
| CI run 3, [48631590213](https://github.com/hasannayeeem/visual-website-builder/actions/runs/48631590213) (`282ff4d`, Playwright 1.64.1: Chromium 156.0.8078.4, Firefox 157.0, WebKit 27.2) | ✅ `verify` and `performance` both passed. 1,437/1,437 unit tests; coverage unchanged; build with no warnings; functional E2E **342/342**, of which 2 WebKit tests passed only on retry (`edit-properties.spec.ts:9`, `html-export.spec.ts:134`); performance **12/12** with 1 worker and 0 retries. The browser-install step took 1,513 s in `verify` and 64 s in `performance` (not investigated). |
| Bundle size (`npm run bundle-size`; local and CI builds identical) | The editor page references 10 JavaScript files: 1,492.8 KiB raw, **473.1 KiB gzip** (level 9). CSS: 0.1 KiB. All of `.next/static`: 1,521.7 KiB. |
| Branch protection | Read back: checks `verify` and `performance`, strict, `enforce_admins` true, 0 required approvals, force pushes and deletion off |
| Deployment | `https://visual-website-builder-one.vercel.app`, HTTP 200, `server: Vercel`, HSTS. Vercel's commit status reads success on **`282ff4d`**, the head of `main`. The page HTML names no outside origin. Deployed bundle: 1,493.3 KiB raw JavaScript, 483.6 KiB as served (Brotli). Vercel builds the app itself, so its chunk names differ. |
| Deployed functional E2E (`PLAYWRIGHT_BASE_URL=… playwright test --grep-invert @perf --workers=2`, local Playwright 1.57.0) | ✅ **342/342**, zero retries. Includes `no-network.spec` (6/6: no request outside the app's origin during the core journey) and every axe scan, including the 30 runs of `a11y.spec` and `a11y-smoke.spec`: 0 serious or critical. |
| Deployed performance (`--grep @perf --workers=1 --retries=0`) | ❌ EXIT 1: 11 passed, **1 failed**: WebKit NFR-2 undo p95 **55 ms** (threshold < 50). Not re-run. |
| README screenshots (P11-D9) | 6 PNGs re-captured from `https://visual-website-builder-one.vercel.app` (`282ff4d`) with Playwright 1.57.0 Chromium: `editor.png`, `inspector.png` (new), `mobile-row-wrap.png`, `preview-tablet.png` (byte-identical to the previous capture), `drag-and-drop.png`, `auto-fit-1280.png`. All are referenced in the README; none removed. The capture script stays in the session scratchpad, not the repository. |
| Local `npm run verify` (2-worker functional gate; macOS 13, Playwright 1.57.0) | ✅ EXIT 0 in 581 s. 1,437/1,437 unit tests; coverage 98.57% lines, 91.65% branches, 97.42% functions, 97.23% statements; build clean; functional E2E **342/342**; performance **12/12**. Event Timing p95: Chromium edit **64 ms** (25/50 entries), undo **56 ms** (1/50), redo **64 ms** (1/50). |

**NFR status after P11** (p95; approximation / Event Timing; tables per environment in [docs/PERFORMANCE.md §7](docs/PERFORMANCE.md#7-phase-11-ci-and-deployed-measurements))

| NFR | Local (P10; P11 gate) | CI | Deployed | Status |
|---|---|---|---|---|
| NFR-1 edit latency | Chromium 40.0 / **64** ❌; P11: 40.9 / **64** ❌ | Chromium 37.4 / **56** ❌; Firefox 12 / < 16; WebKit 29 / 24 | Chromium 41.4 / **72** ❌; Firefox 23 / **80** ❌ (7/50 entries); WebKit 39 / unsupported | **Not met in Chromium in any environment (accepted limitation, P11-D7).** Firefox missed by Event Timing in the single deployed run (accepted, P11-D8). Met in WebKit wherever measured. |
| NFR-2 undo/redo latency | P10 met (Chromium Event Timing 32); P11: Chromium undo **56**, redo **64** ❌ (1/50 entries each) | Chromium undo **64** ❌ (7/50 entries); others met | Chromium undo **64** ❌ (2/50 entries); WebKit undo **55** ❌ (approximation) | **Not met in Chromium by the conservative reading in CI, on the deployment and in the P11 local run (accepted, P11-D7 and P11-D8).** Met in the P10 local run. WebKit missed in the single deployed run (accepted, P11-D8). |
| NFR-3 LCP < 2.5 s | Chromium 392, Firefox 529; P11: 392, 493; WebKit unsupported | ≤ 523 in all 3 browsers (WebKit 102) | Chromium 1,224, Firefox 1,614; WebKit unsupported | **Met** wherever measured. WebKit was measured only in CI. |
| NFR-4 axe | passed | passed | passed | **Passed** (automated scope) |
| NFR-6 cross-browser | pinned browsers | 342/342 on newer browsers, 2 retried | 342/342 | **Passed in CI** on Playwright 1.64.1 browsers, not the newest (1.65.x was blocked upstream) |
| NFR-11 no network | passed | passed | passed (deployed origin) | **Passed** |

The Event Timing p95 is over the reported entries only (16 ms or more), the harness's convention, which is conservative when few inputs are slow. Thresholds and assertions are unchanged.

**Resolved by the human (2026-12-11):**
1. The deployed run's misses and the P11 local Chromium undo/redo readings are accepted as limitations (P11-D8).
2. The p95 reading stays conservative. Over all 50 inputs (unreported inputs under 16 ms), Chromium undo/redo locally (1/50) and undo on the deployment (2/50) would be under 16 ms. This is recorded for context only; the status does not use it.

**Review checkpoint:** final human sign-off.

**Final approval (human, 2026-12-11):** the human approved the final Phase 11 deliverables and the documented limitations (P11-D7, P11-D8), and approved merging PR #1. Verified before merging: PR head `beeb428`, both required checks passed on that commit, and branch protection unchanged. PR #1 was merged with a normal merge commit and no admin override, as **`d817437`**. After merging:
- CI on `main` ([run 48648982169](https://github.com/hasannayeeem/visual-website-builder/actions/runs/48648982169)) passed `verify` (functional E2E 342/342) and `performance` (12/12; 1 worker, 0 retries).
- Vercel's production status for `d817437` reads success, and the production URL returns HTTP 200.

**Phase 11 and the original P0–P11 roadmap are complete.** Unmet NFRs are not passes. Chromium NFR-1, the NFR-2 Event Timing findings and the single-run deployed misses stay accepted limitations. GPU/raster tracing and the deferred enhancements remain future work.

---

## AI productivity log
Fill this in at the end of each phase. Leave a cell empty rather than estimating after the fact.

| Phase | Est. time | Actual time | Plan/spec iterations | Human corrections | Defects caught (tests / review) | Rework | AI share (qual.) | Notes |
|---|---|---|---|---|---|---|---|---|
| P0 | | | 3 plan revisions | 8 architectural corrections + 3 scope directives | 0 / 0 (no code) | none | AI drafted all docs; human set scope and corrections | Time not measured. See learning-log §4. |
| P1 | | | 0 | 0 (4 decisions given up front) | 6 environment/version incompatibilities caught by engine/peer checks and the Playwright installer | 1 reinstall (Playwright 1.65.1 → 1.57.0) | AI did all setup and verification; human set the decisions | Time not measured. See learning-log §4. |
| P2 | | | 1 (plan → 4 clarifications D1–D4) | 0 during implementation | The red phase (tests failing first) was confirmed in all 4 cycles. Writing the tests exposed 1 design gap: reserved node IDs (I-1). 1 lint warning. The randomized suite found no defects. | Prettier reformat; 1 lint fix | AI wrote tests and implementation; human approved the plan and D1–D4 | Time not measured |
| P3 | | | 1 (plan → 4 decisions P3-D1 to P3-D4, approved before coding) | 0 during implementation | Red phase confirmed for history, selection and store. 2 test-authoring errors and 1 test typing error caught by the test run or typecheck and fixed in the tests; 0 implementation defects found by the oracle or mutation checks | Prettier reformat | AI wrote tests and implementation; human approved the plan and decisions | Time not measured |
| P4 | | | 1 plan + 3 follow-up questions (P4-D1 to D4, M1–M5 at planning; D5 and D6 from a clarification/SPEC conflict; D7 as a consequence of D6), all approved before coding | 0 during implementation; 4 approvals at the recovery review | Red phase confirmed in all 6 cycles. Found during implementation: 1 library gap (Zod `__proto__` record key), 2 test-fixture or measurement errors, 1 P3 test timeout under load. Mutation: first 11/12 cleanly detected and 1 crash (M10); after the approved M10 regression test, 12/12 cleanly detected, 0 crashes, 0 survived. | Recovery after the interruption: 1 leftover mutant restored; mutation run redone in isolation (once more after a classifier parsing bug) | AI wrote tests, implementation and the mutation tooling; human approved decisions, clarifications and the recovery plan | Time not measured |
| P5 | | | 2 plan rounds (P5-D1 to D4, then R1–R7) + 1 question (P5-D5), all before coding | 0 during implementation | Unit/component: test-authoring errors caught by runs, lint or typecheck (harness structure, timers under AntD, jsdom gaps, a wrong expected string, one bogus test rewritten). E2E/axe: 1 real a11y defect (contrast, 3 colour sources); 3 test-authoring issues (axe timing, Select locator, Firefox race) | Contrast fix + test fixes; 1 full `verify` re-run | AI wrote tests, implementation and E2E; human approved plan, decisions and refinements | Final self-review found 2 more (R3 stale draft after undo → redo; SPEC §8.5 panel move buttons), both fixed test-first. Manual review found 1 more: antd deprecation warnings (4 APIs), invisible to the pipeline; fixed, plus a test guard. Time not measured |
| P6 | | | 2 plan revisions (P6-D1 to D6, then 7 refinements → D7, D8), approved before coding | 0 during implementation (awaiting review) | Red phase confirmed in the 3 test-first cycles. Found by runs: 1 type error (dnd-kit listener typing), 1 jsdom gap (`scrollIntoView`), 1 unit timeout under parallel coverage load, 3 persistence E2E × 3 browsers broken by dnd-kit's extra `role="status"` region (ambiguous test query, not a product defect). A SPEC re-check found the activation distance (5 → 6 px) and 3 stale SPEC §8 statements | Test helper scoped to the footer; 2 extra `verify` runs | AI wrote tests, implementation and E2E; human approved the plan, decisions and refinements | All 12 new E2E passed on Chromium on the first run. Time not measured |
| P7 | | | 2 plan revisions (P7-D1 to D8; revision 2 after 5 review points) + 1 clarification (breakpoint kept on exit), all before coding | 2 manual review rounds: round 1, 4 layout defects reported (3 had one root cause: fixed AntD header height; 1 was the Next.js dev indicator); round 2, compact toolbar requested; round 3, auto-fit requested (reverses P7-D2's no-transform rule) | Red phase confirmed in all three test-first cycles. Missed by AI: the automated suite asserted controls via roles, never their on-screen geometry, so a clipped toolbar passed 165 E2E tests. Found during implementation: CSS forbids pseudo-elements inside `:where()` (design correction); `Segmented` a11y (fallback used); 3 E2E test-authoring issues (hidden AntD radio inputs, keyboard-drag listener timing, library source outside the work area) and 1 wrong overflow example (300 px padding still wrapped) | Review fixes: round 1 two style/config lines + 24 E2E geometry tests; round 2 compact toolbar (`HeaderBar`, icon-only actions, device icons, header-scoped AA contrast tokens) + 5 unit / 6 E2E tests; 6 full `verify` runs (2 failed: one real contrast defect, one load-induced flake from my concurrent server); round 3 auto-fit: 1 helper, 2 components changed, 11 unit / 54 E2E tests, 3 approved assertion changes | AI wrote tests, implementation and E2E; human approved the plan, decisions, clarification, three review rounds and the final result | Time not measured |
| P8 | | | 1 plan + refinements (P8-D1 to D8, approved before coding); 1 decision during implementation (the "Export" menu) | 0 during implementation; 1 manual review defect (Button stretched in export and preview), fixed test-first | Red phase recorded for every core and UI step (security corpus and E2E written after the code). Mutation: 9/9 detected (8 by the security suite, 1 by the escape unit tests). Test-authoring errors found by first runs: 5 (doctype check, stylesheet slice, download extension, Undo precondition, Firefox request events). Gate: 15 header-layout failures (led to the "Export" menu). Review: independent PASS (F1–F5, no Critical/High); follow-up PASS (N1–N3, Low) | "Export" menu; Button `fit-content` fix + golden line + SPEC §11.2 row; 4 full verification runs (2 failed at default workers: layout, then intermittent timeouts; 2 passed with 2 workers) plus diagnostic stress and A/B runs | AI wrote tests, implementation, E2E and diagnostics; human approved the plan, decisions, the menu, the 2-worker gate, and found the Button regression | Default-worker E2E instability unresolved (root cause unproven). Time not measured |
| P9 | | | 1 plan + 1 refinement round (D1–D8, then D2′, D3′, D3″, D7′, D8′), all before coding; 1 requirement during implementation (failed manual Run) | 1 decision during implementation: the heading-size scope amendment (WebKit `h1`) | Red phase recorded for every core, state and UI step (exceptions listed). Found by tests: 1 cross-browser rendering mismatch (WebKit `h1`, by the new parity test); 1 real a11y defect (tab contrast, by axe); 1 pre-existing a11y finding (Image select target, recorded). Mutation: 7 controller/store mutants detected after removing redundant guards. Test-authoring errors: 2 fixtures, 3 harness issues. Gate attempt 1: 1 pre-existing Firefox flake (1/90 on P8 and P9) | Heading-size amendment + golden lines; tab AA tokens; guard simplification; 4 tests settle the inspector before their baseline; 2 gate runs plus a P8 baseline A/B | AI wrote tests, implementation, E2E and diagnostics; human approved the plan, refinements, the failed-run requirement and the amendment | Review: independent FAIL (F1 High, F2 Medium, F3 Low, F4–F6 Info); follow-up PASS (R1 Low, R2–R3 Info). Remediation: F3 fixed test-first (2 red; mutation 2/2 detected); F1 test split then approved 15 s per-file timeout (repeat checks before it: 1/10 and 1/4 failed; after: 3/3 coverage runs and 1 full chain passed); F2 and R1 documentation only. Final gate: 1367/1367, 98.5% lines, E2E 291/291 (2 workers). Manual browser review passed. Time not measured |
| P10 | | | 1 plan revision (D1–D11) before coding; human dispositions after the independent review (R1–R11) | During implementation: the F1 perf fix, stop the flake hunt at 90, rerun the gate. Follow-up: gate split, F6, F7 | Red phase for F1–F3 and F6; mutation checks for F1, F3 and F6 (4 mutants, all detected). Found by tests: 2 serious axe findings (F2, F4), 1 SPEC E10 defect (F3), 2 render-scope perf defects (F1, F6), 2 test races (F5 keyboard, F7 dialog animation) | 2 failed gates (perf under parallel load; Firefox flake); gate split; 1 passing follow-up gate; A/B and diagnostic runs | AI wrote tests, fixes, harnesses and diagnostics; human approved plan, fixes and dispositions | Independent review: BLOCKED (R1–R2 High). Follow-up gate EXIT 0. Open: Chromium NFR-1 Event Timing 64 ms (not verified). Time not measured |
| P11 | | | 1 plan (preflight + 5 decisions), approved before external actions | 4 decisions during execution: the build-cache exemption, the CI Playwright pin to 1.64.1, the limitations disposition, and the token scope (run by the human) | CI found 2 environment problems (build notice; upstream Firefox crash), both investigated from logs and traces before any change; deployed run found 2 more latency misses | 3 CI runs to green; 1 push blocked by token scope | AI wrote the workflow, scripts, config and docs, and ran the verifications; human approved decisions, authorized GitHub, set up Vercel | Time not measured |

## Open questions
| # | Question | Raised | Proposed answer | Status |
|---|---|---|---|---|
| Q1 | Scaffold method for P1 (create-next-app via temp directory vs manual) | P0 | create-next-app in a temp directory, then move; strip unused files | Resolved (human, 2026-12-02): temp-directory scaffold |
| Q2 | Next.js / React major versions to pin | P0 | Latest stable at P1 start, confirming AntD and dnd-kit compatibility | Resolved: Next 16.4.6, React 19.3.1 (ADR-011) |
| Q3 | Should JSON import become undoable in future? | P0 | No for MVP (SPEC §6.2); revisit after P10 | Resolved (human, 2026-12-02): import and reset clear history after confirmation |
| Q4 | Upgrade the dev machine from macOS 13 so the latest Playwright and an up-to-date WebKit can be used? | P1 | Upgrade before P10, or run P10 E2E in Linux CI | Resolved (human, 2026-12-02): no macOS upgrade now. Keep Playwright 1.57.0 locally. Reassess at P10 and use Linux CI with supported browser versions if needed for NFR-6 evidence. See risk R1. |
| Q5 | ESLint 9 is out of upstream support. When should we move to ESLint 10? | P1 | When `eslint-config-next`'s plugins declare ESLint 10 support | Resolved (human, 2026-12-02): reassess at P10; known risk R2 meanwhile |

## Known risks
| ID | Risk | Impact | Mitigation / owner decision | Reassess |
|---|---|---|---|---|
| R1 | Local Playwright is pinned to 1.57.0 because macOS 13 has no newer browser builds. Its binaries are older (Chromium 143.0, Firefox 144.0) and WebKit build 2140 is **frozen** (no updates on macOS 13). | Local E2E may miss regressions that only show in current browsers, especially current Safari/WebKit. Local results are not sufficient evidence for NFR-6 "current versions". | Use the pinned version locally only. At P10, if the OS is unchanged, run the full E2E suite in Linux CI with supported current Playwright and browser versions, and treat that as the NFR-6 evidence. **P11:** done. CI runs Playwright 1.64.1 browsers on Linux (ADR-013); 1.65.x was blocked by an upstream Firefox crash. | When the OS is upgraded, or a fixed Playwright ships |
| R2 | ESLint 9.39.5 is out of upstream support (npm deprecation notice). | No upstream security or bug fixes for the linter (dev-only tool; not shipped to users). | Pinned exactly; dev-time only. Move to ESLint 10 once the `eslint-config-next` plugin peer ranges allow it. | P10 |
| R3 | `src/app/**` is excluded from unit coverage. | Logic placed in route files would escape the coverage thresholds. | Allowed only while `src/app` is thin framework wiring (AGENTS.md §7.11). Business logic must live in core, state, platform or features. Reviewed at every phase checkpoint. | Every phase |
| R4 | TypeScript pinned to 6.0.x (7.x not supported by typescript-eslint). | Upgrading to TypeScript 7 is blocked. | Exact pin; recheck the typescript-eslint peer range at P10. | P10 |
