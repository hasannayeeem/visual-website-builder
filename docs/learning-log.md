# Learning Log — AI-Assisted Development

| Field | Value |
|---|---|
| Purpose | Record how AI assistance is used, the architectural decisions and trade-offs, and what was learned per phase |
| Related | [PRD](./PRD.md) · [SPEC](./SPEC.md) · [PLAN](../PLAN.md) · [AGENTS](../AGENTS.md) |

Honesty rule: record what actually happened, including AI mistakes and rework. Metrics come from logged data only (see the PLAN.md productivity log).

---

## 1. AI-assisted development workflow

### 1.1 Roles
| Role | Responsibilities |
|---|---|
| **Human (architect / owner)** | Sets objectives and constraints, chooses between options, approves each phase, reviews evidence, owns commits and deployments |
| **AI assistant (senior engineer / partner)** | Analyses requirements, proposes options with recommendations, drafts documents and code, writes tests first, runs verification, reports evidence honestly |

### 1.2 Loop used for every phase
```
Analyse → Clarify (questions with recommended answers) → Plan (reviewed) →
Spec / tests first → Implement → Verify (commands, evidence) →
Log (this file + PLAN) → Human review → next phase
```

### 1.3 Prompting patterns that worked in P0
- **Role and constraints up front:** "Act as a senior software architect…", plus the stack, constraints and "do not write code yet". This kept the first answer at the analysis level.
- **Explicit stop points:** "Wait for my approval" and "Stop after Phase 0" created natural review gates.
- **Clarifying questions with recommended answers:** asking 4 focused questions, with recommendations, settled scope quickly (hierarchy, inspector type, responsive model, extras).
- **Correction lists:** the human's numbered list of architectural corrections (8 items) was precise enough to apply without ambiguity. That works better than vague "make it more robust" feedback.
- **Resumable sessions:** after an interruption, "resume from where you stopped; don't restart" plus an inspection of the files on disk kept completed work intact.

### 1.4 Guardrails
- Approval checkpoints (AGENTS.md §8) for phase transitions, dependencies, schema changes, commits and deploys.
- Evidence-only claims: NFRs stay "not yet verified" until measured.
- Single sources of truth, which keep AI-generated documents from drifting apart:
  - dependencies → AGENTS §3
  - NFR thresholds → PRD §4
  - history semantics → SPEC §6.2
  - validation pipeline → SPEC §9.3

---

## 2. Decision index
| ADR | Decision | Status |
|---|---|---|
| ADR-001 | Normalized document model | Accepted |
| ADR-002 | Snapshot-based undo/redo with key-based coalescing | Accepted |
| ADR-003 | Framework-independent `core/`, React renderers in `features/` | Accepted |
| ADR-004 | Scoped canvas container instead of an iframe for the MVP preview | Accepted |
| ADR-005 | Rule-based inspector; LLM only via a future server-side provider | Accepted |
| ADR-006 | Zod as the single source of truth for types and validation | Accepted |
| ADR-007 | Hand-written string serializer for HTML export | Accepted |
| ADR-008 | Ordered validation pipeline with a version envelope | Accepted |
| ADR-009 | Fixed hierarchy: Sections at the root, leaves inside, no nesting | Accepted |
| ADR-010 | Preview-only breakpoints (no per-breakpoint props in MVP) | Accepted |
| ADR-011 | Toolchain versions: latest *compatible*, pinned exactly, Node 24 LTS | Accepted (approved by human 2026-12-02) |
| ADR-012 | Reusable, review-only `/phase-review` Claude Code skill | Accepted (approved by human 2026-12-07) |
| ADR-013 | CI-only Playwright override (1.64.1); lockfile stays on 1.57.0 | Accepted (approved by human 2026-12-11) |

---

## 3. Architecture decision records

### ADR-001 — Normalized document model
- **Context:** The editor moves, deletes, duplicates and selects nodes by ID, and undo needs cheap snapshots.
- **Decision:** `{ page, rootIds, nodes: Record<id, Node> }`, with Sections holding `children: id[]` (SPEC §3).
- **Alternatives:** a nested tree (natural to render, but O(n) lookups and path-based updates); a flat array with parent pointers (ordering is awkward).
- **Consequences:** O(1) access and moves; structural sharing makes snapshots cheap. Invariants (I1–I6) must be checked explicitly, because the shape alone doesn't guarantee a valid tree.

### ADR-002 — Snapshot undo/redo with coalescing
- **Context:** Undo/redo is a required MVP feature and must cover every edit type, including typing.
- **Decision:** `past/present/future` snapshot stacks; a 500 ms sliding coalescing window keyed by `nodeId:propPath`; limit 100; replace actions clear history (SPEC §6).
- **Alternatives:**
  - the command pattern with inverse operations: smaller memory, but every operation needs a correct inverse, and those inverses are a common bug source
  - JSON patches: extra complexity or an extra dependency
  - immer patches: a new dependency
- **Consequences:** simple, generic and easy to test. Memory is bounded by structural sharing and the limit. Collaboration would need a move to operation-based history.

### ADR-003 — Framework-independent core
- **Context:** Maintainability (NFR-10), testability, and an export path that can't depend on React.
- **Decision:**
  - `core/` holds schemas, defaults, field metadata, style mapping, serialization, history, persistence and inspector logic, and depends only on `zod`.
  - React renderers and icons live in `features/` as exhaustive records.
  - Layers are lint-enforced (SPEC §2).
- **Alternatives:** colocating React components with definitions is convenient, but it pulls React into the export and test layers.
- **Consequences:** fast node-environment tests and a clear review surface. A new component touches three places, enforced by the type system.

### ADR-004 — Scoped canvas container, not an iframe
- **Context:** The preview must reflect device widths and keep AntD styles out of user content.
- **Decision:** A fixed-width, scoped `.aiwb-canvas` frame with a shared base stylesheet; no transform scaling. Rely on intrinsic responsiveness (SPEC §10).
- **Alternatives:** an iframe gives true isolation and media queries, but complicates dnd-kit across frames, focus management and the store connection.
- **Consequences:** a simpler DnD and accessibility story. Media queries can't be previewed, which is acceptable because MVP props are not per-breakpoint (ADR-010). The migration path is documented.
- **Partially superseded (2026-12-07) by P7-D9 (auto-fit canvas):** "no transform scaling" no longer holds. The frame keeps its logical breakpoint width but is scaled **down** (never up) with a CSS transform to fit the work area (SPEC §10.2). The rest of this ADR stands: a scoped container, not an iframe, with the shared base stylesheet and intrinsic responsiveness.

### ADR-005 — Rule-based inspector; server-side LLM only in future
- **Context:** No paid LLM in core functionality; the security of API keys.
- **Decision:** a deterministic `RuleBasedProvider` behind an `InspectorProvider` interface. A future LLM provider must go through a server Route Handler with a server-only key and Zod-validated responses. No keys in the browser, ever (SPEC §12.4).
- **Alternatives:**
  - a browser key the user brings themselves: rejected, because the key would be exposed in client storage and to XSS
  - a local in-browser model: heavy download, and it adds dependencies
- **Consequences:** reliable, testable inspector results at zero cost. "AI" capability is an explicit, secure extension point rather than a hidden requirement.

### ADR-006 — Zod as the single source of truth
- **Context:** The same shapes need TypeScript types, runtime validation (storage, import, property edits) and migrations.
- **Decision:** define schemas in Zod and derive types with `z.infer`. Version-specific schemas are kept for migrations.
- **Alternatives:** hand-written type guards (no dependency, but duplicated and drift-prone); JSON Schema plus a validator (heavier).
- **Consequences:** one small approved dependency. Validation errors are structured enough for user-facing messages.

### ADR-007 — Hand-written HTML serializer
- **Context:** Export must be secure, deterministic and generated outside React.
- **Decision:** a pure string builder with context-specific escaping, an allowlisted URL policy, and validated CSS per property, all CSS in one `<style>` block (SPEC §11).
- **Alternatives:** `renderToStaticMarkup` (a React dependency in core, and less control over the head and CSS output); a template engine (a new dependency).
- **Consequences:** every output byte can be reviewed; the security suite tests exactly what ships. There is more code to own, mitigated by the payload corpus and snapshot tests.

### ADR-008 — Ordered validation pipeline with a version envelope
- **Context:** Stored and imported data may be corrupt, outdated, from the future, or invalid in ways a schema can't catch. Data must never be lost silently.
- **Decision:** parse → envelope → reject future versions → validate and migrate older versions step by step → validate against the current schema → check invariants → accept. Failures produce a backup; if the backup fails, the original stays untouched and autosave is disabled (SPEC §9.3 – §9.4).
- **Alternatives:** validate only the current schema (old data breaks); best-effort repair (silent data changes).
- **Consequences:** predictable and testable error states, and an explicit user choice before any destructive action.

### ADR-009 — Fixed hierarchy
- **Context:** Nesting greatly complicates DnD, invariants and tests.
- **Decision:** Sections only at the root, leaves only inside Sections, no nested Sections. A single `canPlace` rule enforces it.
- **Consequences:** a focused MVP. The data model (`children` on Sections) allows relaxing this later with a migration.

### ADR-010 — Preview-only breakpoints
- **Context:** Per-breakpoint styling multiplies schema, UI and testing effort.
- **Decision:** breakpoints change only the frame width. Styles are shared across breakpoints and rely on intrinsic responsiveness.
- **Consequences:** a faithful preview without media queries; a documented upgrade path (SPEC §10.4).

### ADR-011 — Toolchain versions: latest compatible, pinned exactly
- **Context:** The human decided to use the latest compatible stable versions. The newest release of several packages conflicted with peer ranges or with the development machine (macOS 13.5, system Node 20.6.1).
- **Decision:**
  - **Node 24 LTS** via the existing nvm installation and `.nvmrc`
  - **Next 16.4.6, React 19.3.1**, AntD 6.7.2, Zustand 5.1.0, Zod 4.6.7, dnd-kit (core 6.3.1, sortable 10.0.0), Vitest 5.1.2
  - **TypeScript 6.0.3**, not 7.x: typescript-eslint requires < 6.1
  - **ESLint 9.39.5**, not 10.x: the eslint-config-next plugins support only up to 9
  - **Playwright 1.57.0**, not 1.65: the newest release with mac13-arm64 browser builds
  - All versions pinned exactly (`--save-exact`)
  - Other P1 decisions:
    - Prettier excludes Markdown (keeps doc tables readable as raw text)
    - coverage excludes `src/app/**` (thin Next.js composition roots, covered by E2E)
    - `agentRules: false` keeps AGENTS.md the single source of agent rules
- **Alternatives:**
  - downgrade Next.js and Vitest to fit Node 20.6: rejected, because Node 20 is end-of-life
  - run E2E only in Linux CI: postponed to P11, but local evidence is needed per phase
  - install Docker: not available on this machine
- **Consequences:**
  - The local WebKit build is frozen (no updates on macOS 13), so final NFR-6 evidence should also come from CI or an upgraded OS (PLAN Q4).
  - ESLint 9 is out of upstream support (PLAN Q5).
  - Exact pins make upgrades deliberate and reviewable.
- **Approval (human, 2026-12-02):**
  - **Accepted**, including all version deviations.
  - macOS stays on 13. Playwright 1.57.0 is kept temporarily for local development; its browser binaries are old and WebKit is frozen (PLAN risk R1).
  - Browser compatibility is reassessed at P10, with Linux CI on supported browser versions used for NFR-6 evidence if needed.
  - ESLint 10 is reassessed at P10; ESLint 9's unsupported status is a known risk (R2).
  - The `src/app` coverage exclusion holds only while that directory is thin framework wiring (AGENTS.md §7.11, risk R3).
- **Technical debt TD-1, recorded in P5 (accepted by the human, 2026-12-07): axe/Playwright type mismatch.**
  - **Mismatch:** `@axe-core/playwright@4.14.1` depends on `playwright-core@^1.63` and npm resolves its own nested `playwright-core@1.65.1`, while `@playwright/test` stays pinned to 1.57.0 (above). The two `Page` *types* differ (1.65 adds methods such as `ariaSnapshotJSON`), so `new AxeBuilder({ page })` doesn't typecheck.
  - **Workaround (test-only, narrowly scoped):** one documented `page as unknown as AxePage` cast in `tests/e2e/a11y-smoke.spec.ts`. No application code, configuration or dependency changed.
  - **Runtime compatibility verified:** the axe smoke test passes on Chromium, Firefox and WebKit against the 1.57.0 browsers, in every full `npm run verify` since P5 (69/69 E2E). AxeBuilder only injects and evaluates scripts through APIs that exist in both versions.
  - **Exit criteria:** remove the cast when `@playwright/test` can move to a version satisfying axe's `playwright-core` range (with the macOS/CI decision at P10, risk R1), or if a later axe release narrows the mismatch. Reassess at P10.

### ADR-012 — Reusable, review-only `/phase-review` Claude Code skill
- **Context:** Every phase ends with a human review. Until P7 the review procedure was re-typed as a prompt each time, so severity scales, verdict rules and report formats drifted between phases. The agent that implemented a phase also reviewed it, in the same conversation.
- **Decision:** a project skill, `.claude/skills/phase-review/SKILL.md`, invoked only by a human (`/phase-review <phase>`; `disable-model-invocation: true`), run inline. It reads the phase's own PLAN section and the sections it cites, so nothing phase-specific is written into it. It reviews scope, requirements, architecture, security, regressions, tests, dependencies and documentation, and ends with a PASS, FAIL or BLOCKED verdict, findings with severities and `file:line`, and the human decisions still open. It never fixes, commits or starts a phase.
- **Alternatives:**
  - **More rules in AGENTS.md:** rejected. They're loaded in every session and mix standing rules with a task procedure.
  - **A repeated prompt:** rejected because it drifts and isn't versioned.
  - **Forked execution (`context: fork`):** evaluated and kept as an option; see Consequences.
  - **A `PreToolUse` hook that blocks mutating commands:** deferred.
- **Consequences:**
  - **Enforced, demonstrated by a probe and a control run:** the model cannot invoke the skill; Edit, Write and NotebookEdit are removed while it runs; the user's permission rules still apply.
  - **Not enforced:** Bash can still change files and Git state (a `touch` succeeded under the same restrictions). The skill states that it is not a security sandbox, and its review-only rules are instructions. The tool restrictions can also end when the user sends the next message.
  - **Inline vs fork (same phase, same repository state):** both gave the same verdict. The fork cost about a third more and picked the more accurate base commit. Each run found one valid issue the other missed, so a review is a useful sample, not an exhaustive audit.
  - **Independence comes from the session, not the skill:** the Phase 7 review was run by the human in a fresh Claude Code session (an agent handoff), not by the agent that built Phase 7.
- **Approval (human, 2026-12-07):** architecture, inline V1, explicit approval before long verification gates, deferred hook, and the severity and verdict rules. Validation results are in the post-P7 learning-log entry.

### ADR-013 — CI-only Playwright override (1.64.1); lockfile stays on 1.57.0
- **Context:** NFR-6 asks for the E2E suite on *current* browser versions, and P10-D6 moved that evidence to CI. ADR-011 pins Playwright 1.57.0 because it is the newest release with browser builds for the macOS 13 development machine. Upgrading the pin would stop local E2E, and so the local `npm run verify`, from running on that machine. The upgrade needs no code changes: 1.65.2 requires Node ≥ 20 (we use 24), and `@axe-core/playwright` accepts any `playwright-core` ≥ 1.0.
- **Decision (Option B):**
  - `package.json` and `package-lock.json` keep `@playwright/test` 1.57.0.
  - Both CI jobs run `npm install --no-save @playwright/test@1.65.2` after `npm ci`, followed by `git diff --exit-code -- package.json package-lock.json`, which fails the job if anything was saved.
  - CI then prints `npx playwright --version` and the browser builds (`playwright install --dry-run`).
  - The version lives in a single place: `PLAYWRIGHT_CI_VERSION` in `.github/workflows/ci.yml`.
- **Alternatives:**
  - **(A) Upgrade the pin everywhere:** rejected, because local E2E would no longer run on macOS 13.
  - **(C) Also run CI on 1.57.0:** rejected; it doubles CI time for little evidence.
- **Consequences:**
  - CI and local runs use different Playwright and browser versions, so a result can differ between them. Each evidence row records its own environment.
  - The CI-installed tree isn't in the lockfile. It is reproducible only to the extent that `@playwright/test@1.65.2` pins exactly `playwright@1.65.2`.
  - When the development OS is upgraded, the pin should move to the CI version and this override should be removed.
- **CI version changed to 1.64.1 (human-approved 2026-12-11):** CI run 48626973030 on 1.65.2 failed only in Firefox 159 (build 1572): 27 of 114 Firefox tests ended in "Page crashed" on every attempt (81 crashed attempts). Chromium passed 114/114, and WebKit 114/114 with one test passing on retry. No assertion failed before a crash. This matches an open upstream regression (microsoft/playwright#43967): Firefox 159 in Playwright 1.65.0–1.65.2 crashes during accessibility-tree reads such as `getByRole` with a name and axe scans; 1.64.1 is reported as the last good release. CI therefore uses 1.64.1, the newest release without it. No test, assertion or threshold changed. Move back up once a fixed release ships. The original 1.65.2 decision text above is kept as history.
- **Build-warning gate (amendment, human-approved 2026-12-11):** the first CI run (48625980480) failed the "warnings as errors" build step on one line, `⚠ No build cache found`. Next prints it on CI whenever `.next/cache` is missing (`getCacheDir` in `next/dist/build/index.js`). The fix is the cache Next documents (`actions/cache` on `.next/cache`), plus an exemption for exactly that notice, because an empty or expired Actions cache would otherwise fail the gate for reasons unrelated to the code. Every other warning line still fails the job. CI builds also set `NEXT_TELEMETRY_DISABLED=1`.
- **Approval (human, 2026-12-11):** Option B, including documenting it in AGENTS.md and here.

---

## 4. Phase entries

### P0 — Documentation (2026-12-01)

**What happened**
1. **Initial analysis.** The AI analysed the requirements, listed 14 ambiguities, recommended an MVP scope, identified architectural risks, and asked 4 clarifying questions with recommended answers.
2. **Human decisions.** The human accepted all recommendations (Sections at root with leaves inside; rule engine plus LLM hook; preview-only breakpoints) and **added all four optional extras** (undo/redo, page settings, JSON import/export, Zod).
3. **Phase 0 added.** The human required a documentation-only Phase 0 and stressed that undo/redo is mandatory.
4. **Eight architectural corrections.** The human reviewed the revised plan and required these changes, which the AI applied:
   - a pure `core/`, separated from renderers and icons
   - a stricter validation pipeline, including a backup-failure path
   - LLM as an interface only, with a server-side key
   - stronger export security
   - an explicit dependency list
   - measurable NFRs with evidence
   - exact history semantics
   - a deployment and demonstration phase
5. **Interruption and resume.** The session was interrupted (machine sleep) after four of six documents were written. On resume, the AI checked the files on disk, confirmed PRD, SPEC, AGENTS and CLAUDE were complete, and created only PLAN and this log.

**Decisions:** ADR-001 to ADR-010.

**Lessons**
- The first AI plan was sound but under-specified in exactly the areas where bugs live: failure paths (backup failure), security contexts (CSS and URL validation) and history edge cases (import and reset behavior). A human architectural review added the most value at that point. **Lesson:** ask the AI explicitly to enumerate failure paths and "what enters history" tables, instead of waiting for review to find the gaps.
- Defining each rule in exactly one document (deps, NFRs, history, pipeline) and referencing it elsewhere is what keeps AI-written documents consistent.
- "Not yet verified" as a default status prevents the common AI failure of claiming quality it hasn't measured.

**Consistency verification:** see the Phase 0 verification results below; PLAN.md P0 evidence points here.

**Phase 0 verification results (2026-12-01, run with shell grep checks):**

| Check | Result |
|---|---|
| `git status --short -uall` | Only the 6 Phase 0 files are untracked. No other changes, no commits, no `package.json`, no `node_modules`. |
| FR-1…FR-23 defined in PRD; every FR/NFR ID referenced in any document is defined | Pass (0 undefined IDs) |
| Every FR covered by ≥ 1 user story | Pass (US-1…US-12 cover FR-1…FR-23) |
| Every FR appears in the PLAN coverage map | Pass |
| NFR-1…NFR-12 each have a "not yet verified" row in PLAN P10 evidence | Pass (12/12) |
| ADR references ↔ ADR definitions | Pass (ADR-001…ADR-010 both referenced and defined) |
| Relative markdown links resolve | Pass (0 broken) |
| `SPEC §x` / `PRD §x` / `AGENTS §x` references resolve to headings | Pass. One grep hit (`§1.5` in SPEC §12.4) is a correct PRD reference. |
| NFR thresholds stated only in PRD §4 | Pass (no threshold values elsewhere) |
| Full dependency list only in AGENTS §3 | Pass. PLAN P1 names two ESLint configs as config tasks and defers to AGENTS §3. |
| History constants consistent (500 ms window, 100 limit, 800 ms autosave debounce) | Pass |
| No document claims an NFR is achieved | Pass |
| Undo/redo present as a required MVP feature in PRD, SPEC, PLAN, AGENTS and CLAUDE | Pass |
| Hierarchy (Sections at root, leaves inside, no nesting) stated consistently | Pass (PRD §2.1, SPEC §3.3–3.4, AGENTS §7.2, ADR-009) |
| No API keys in the browser; LLM server-side only | Pass (PRD FR-23/US-12, SPEC §12.4, AGENTS §7.8, ADR-005) |

### P1 — Project scaffold and tooling (2026-12-02)

**What happened**
1. **Decisions up front.** The human gave four decisions before starting: temp-directory scaffold, latest compatible versions, import and reset clearing history, and recording only actual measurements.
2. **Compatibility checks before install.** Checking the engine and peer ranges of every approved package showed:
   - the system Node (20.6.1) was too old
   - TypeScript 7 and ESLint 10 were incompatible with the Next.js lint stack

   These were resolved before installing anything (ADR-011).
3. **Scaffold.** It ran in the scratchpad, and only the needed files were copied in, with no-overwrite copies. Reading the generated files showed that `create-next-app` creates its own `AGENTS.md` and that `next dev` keeps rewriting a managed block in it. Setting `agentRules: false` turns that off, and a `next dev` run confirmed AGENTS.md was left untouched (hash unchanged).
4. **Playwright on macOS 13.** Browser installation failed: Playwright 1.65 has no builds for this OS. Inspecting older `playwright-core` packages found 1.57.0 as the newest release supporting all three browsers, and it was pinned.
5. **Enforcement shown to work, not assumed.** Boundary lint and coverage thresholds were each proved by a deliberate violation that failed and passed again once reverted.
6. **Verification.** `npm run verify` passed end to end; evidence is in PLAN P1.

**Decisions:** ADR-011.

**AI helped with:** checking compatibility across about 28 packages, inspecting package internals (Next's agent-file generator, Playwright's platform table) instead of guessing, and writing the config and boundary rules.

**AI got wrong / rework:**
- Playwright was first installed at the latest version without checking OS support, which meant one reinstall. The engine checks covered Node but not the host OS.
- **Lesson:** for tools that download native binaries, check host-platform support during the compatibility step.

**Human corrections:** none during the phase.

**Human review decisions (2026-12-02):**
- ADR-011 and the version deviations approved.
- No macOS upgrade now; Playwright 1.57.0 kept locally for now; browser compatibility and ESLint 10 reassessed at P10.
- The `src/app` coverage exclusion is conditional on it staying thin.

These are recorded as PLAN risks R1–R4.

**Lessons**
- "Latest" is not one decision. Each package has to be checked against peers, the Node engine and the host OS, and the reason recorded, or the next upgrade will repeat the investigation.
- Generated scaffolds can carry agent-targeted files and self-modifying behavior. Read what a generator writes before merging it into a repository with its own agent rules.
- A guardrail counts as evidence only once it has been seen failing.

### P2 — Core model and component registry (2026-12-02)

**Approved clarifications before implementation.** Planning P2 exposed four places where the approved documents were ambiguous or conflicted with each other. The human approved the recommended option in every case (PLAN P2, D1–D4):

| ID | Clarification | Rationale |
|---|---|---|
| D1 | `toHtml` is left out of `ComponentDefinition` until P8 | A "typed slot" needs either a stub (untested, misleading code) or an optional member (weakens the exhaustive contract). Adding it in P8 alongside its implementation and security tests keeps every member real and tested. |
| D2 | `resolveDrop` moves from P2 to P6 | Its inputs (library item vs node, before/after position, Section-body targets) come from dnd-kit collision results designed in P6. Defining it now would mean guessing an API (a speculative abstraction). `canPlace`, the hierarchy rule, stays in P2. |
| D3 | `addNode` / `duplicateNode` return `{ document, nodeId }` | The store must select the created node (US-1, US-3), and only the operation knows the generated ID. Having the caller pre-generate IDs is clumsy when duplicating a Section, which needs many IDs. |
| D4 | A root leaf is allowed only in an empty document: an atomic Section + leaf, returning the leaf's ID | Keeps the hierarchy rule strict, makes SPEC E4 one undo step, and selects what the user asked to add, not the wrapper. |

**Lesson:** turning a SPEC table into concrete function signatures is when ambiguities appear. Listing them and asking with recommended answers before writing code kept them cheap to resolve.

**Implementation (test-first, 4 cycles).** Each cycle wrote the tests, ran them and saw them fail ("Cannot find module", or assertion failures), then implemented until they passed:
1. **CSS value serializers:** 53 tests
2. **Primitives, style mapping, five component definitions, node schema, registry:** 163 tests in total. The registry suite checks the metadata against the schemas: it derives valid and invalid samples from each field's metadata and runs them through the schema.
3. **Queries, equality, invariants, placement:** 220 in total
4. **Factory, operations and the seeded randomized suite:** 295 in total

**Results** (details and evidence in PLAN P2):
- `npm run verify` exit 0
- `src/core` lines 100%, branches 98.22%
- 0 lint and type errors
- P1 E2E smoke tests still pass in all 3 browsers

**Decisions taken while implementing** (flagged for review in PLAN P2, I-1 to I-5): the main one is restricting node IDs to a safe character set and rejecting `__proto__`, `constructor` and `prototype` as IDs and patch keys.

**AI helped with:**
- turning SPEC tables into one source of truth (`LENGTH_SPECS`) that drives the Zod schemas, the CSS serializers and the panel metadata
- writing metadata-driven consistency tests, so a mismatch between UI limits and validation fails a test instead of reaching users
- the randomized invariant suite. It checks that every operation both succeeded and failed at least once, and that the D4 path ran, so it can't pass without exercising them.

**AI got wrong / rework:**
- One lint warning: an unused destructured variable in a test.
- Prettier reformatted 17 files after the first pass.
- Reserved IDs (I-1) were not in the approved plan. The gap only surfaced while writing the operation tests for `getNode('constructor')`, so the constraint was added test-first and flagged for review rather than silently assumed.

**Human review (2026-12-02):** I-1 to I-5 approved, with clarifications.
- **I-1:** documented in SPEC §3.1, including the P4 import implications.
- **I-2:** verify dangerous keys at every path depth.
- **I-3:** keep the consistency tests.
- **I-4:** throw only for broken generator contracts, verify atomicity, and record store handling as a P3 concern.
- **I-5:** record the button contrast without claiming compliance.

**Process deviation:** I-1 was implemented before it was approved. The reasoning was sound (a security hardening found while writing tests), but it changed a documented schema constraint, which AGENTS.md §8 requires approval for *before* implementation.
- **Corrective rule:** a newly found requirement or constraint gets raised first, even mid-task and even when it looks obviously right. Ask, then implement.

**Closing verification:**
- 12 depth × key prototype-pollution cases. A mutation check removed the guard: 17 tests failed, then all passed again once it was restored.
- Generator-failure atomicity tests, including failures partway through a Section duplicate.
- A review of the 4 uncovered branches. Three remain uncovered on purpose: they only run on documents that break the structural rules. The fourth is a real input path (null-prototype patches) and got a behavioral test.

**Lessons**
- Adversarial tests, such as inherited-property IDs and `__proto__` patch keys, find real design gaps in pure code. Planning reviews didn't catch this one.
- Finding a gap and fixing it are separate steps. In an approval-gated process the fix waits for a decision, even when the fix is small.
- A test suite is only evidence once it has been seen failing against a broken implementation. A one-line mutation check (removing the guard) is cheap proof that the tests have teeth.
- Coverage targets should drive *review* of uncovered code, not tests written just to hit the number. Defensive branches for impossible states can stay uncovered when the reason is documented.
- Randomized tests need guards against passing vacuously: count outcomes per operation and assert that each branch occurred.
- Deep-freezing inputs makes "never mutates its input" a property checked on every call, not just a documented promise.

### P3 — Store and undo/redo history (2026-12-02)

**Approved decisions before implementation** (following the P2 corrective rule, *ask, then implement*). Planning found four questions the documents didn't settle. All four were raised before any code was written, and the human approved the recommended option each time:

| ID | Decision | Rationale |
|---|---|---|
| P3-D1 | `persistence` slice moves to P4, `inspector` slice to P9 | Their types (`PersistenceError`, `Issue`) and behavior don't exist yet. Placeholder slices would be speculative abstractions whose shape later phases would have to fit. |
| P3-D2 | Generator-contract exceptions are rethrown from `applyEdit` with state unchanged | A broken generator is a programmer error. Catching it into store state would hide bugs and add state not in SPEC. Because core operations are pure and throw before returning, "state unchanged" holds automatically, and a test proves it. |
| P3-D3 | A self-cancelling coalesced burst removes its own history entry | Otherwise the user gets an undo step that visibly does nothing. The check is cheap because unchanged nodes are shared (`deepEqual` returns early on identical references). |
| P3-D4 | IDs, clock and the invariant flag are injected now; production implementations come in P5 | Nothing in P3 would use them; building them in P5 keeps them next to their only consumer and keeps `state/` free of platform globals. |

**Implementation** (details and evidence in PLAN P3):
1. **`core/history/history.ts`:** written test-first (red phase confirmed), 19 tests.
2. **`core/model/selection.ts`:** written test-first, 10 tests.
3. **`state/editorStore.ts`:** written test-first, 43 tests, one describe block per SPEC §6.2 row.
4. **Seeded model-based suite:** written *after* the store implementation, so it had no red phase.
   - It is classified as **supplemental model-based verification**, **not** a test-first implementation cycle.
   - It counts as evidence because (a) its oracle uses a different formulation from the code under test, (b) guard assertions prove every behaviour class was exercised, and (c) mutation checks across the P3 suites caught every mutant.

**Results:**
- `npm run verify` exit 0.
- 391 tests in 19 files.
- `src/core`: 100% lines, 98.86% branches. `src/state`: 100% lines, 100% branches.
- No dependency changes, and no new requirements or constraints discovered.

**Process notes (honest record):**
- **Two test-authoring errors.** The code was correct both times; the tests were wrong.
  - A selection-repair test expected a fallback to the deleted parent's *sibling*, beyond the SPEC §5.2 chain. The test was corrected to the spec. Extending the chain would be a requirement change, so I didn't propose implementing it.
  - A store test called `select()` mid-burst. By SPEC §6.2 that breaks coalescing, so the test was really asserting against the spec. The test was fixed.
- **One test typing error** (a mixed-type `it.each` table), caught by `typecheck`, not by Vitest. This shows why `verify` runs `tsc` on test files too.
- **Temporary edits:** the randomized-suite counts and the five mutation checks each used a temporary source edit, reverted from a scratchpad backup and then confirmed restored.
- **No process deviations.** All four decisions were approved before any code was written.

**AI helped with:**
- **The model-based oracle.** It formulates history as a timeline plus cursor, deliberately different from the stacks it checks, and compares every snapshot by reference. Agreement across 16,000 steps is much stronger evidence than example tests alone.
- **Counts of exercised behaviour.** They prove the suite actually exercised self-cancelling bursts (301), the 100-entry limit (127 steps) and replacements (181).

**Lessons**
- When a test fails, first ask whether the **test** matches the spec. Both P3 failures were test bugs. Weakening the implementation to satisfy them would have broken approved behaviour.
- In a test-only check, "no state change" is easiest to assert by object identity (`store.getState()` before and after) plus a subscriber spy. Identity also proves there were no unnecessary re-renders.
- Snapshot history plus structural sharing made the self-cancel check cheap: `deepEqual` returns early on shared node references.
- A model-based test can only be trusted if its oracle doesn't reuse the code under test. Here only `deepEqual` is shared, and it is tested separately.

**Closing review (2026-12-02).** The human asked for a final verification before closing P3. Results are in PLAN P3, "Final closing verification".
- **Decisions:** P3-D1 to P3-D4 were each checked against the code.
- **Test corrections:** each of the two is traced to an exact SPEC rule (§5.2 selection chain; §6.2 "Coalescing break" row). Neither was weakened, because the behaviour each one stopped asserting wrongly is asserted correctly in its own dedicated test.
- **Hygiene:** all temporary changes were confirmed reverted.
- **Gates:** each re-run with its exit code captured (all 0); dependencies unchanged since `fae51d8`.
- **Limitation found, not changed:** a clock moving backwards would still allow coalescing. No requirement covers it, so it's documented rather than implemented, per the *ask, then implement* rule.

**Lesson:** when a test is corrected, the closing evidence should show (1) the spec rule that justifies it and (2) where the behaviour the test previously asserted is now asserted correctly. That is what tells a fix apart from weakening a test.

### P4 — Persistence, validation pipeline, JSON import/export (2026-12-02)

**Approved decisions before implementation (ask, then implement).** Planning found 4 contract gaps or conflicts (D1–D4) and proposed 5 smaller defaults (M1–M5); all were approved. While preparing to implement, the human's clarifications turned out to conflict with the approved SPEC in two places (D5, D6). Following the corrective rule, I stopped and asked before writing any code. That raised one more question (D7).

| ID | Decision | Rationale |
|---|---|---|
| P4-D1 | Prove migrations with a hypothetical v2 config | PLAN asked for a v0 → v1 test, but the SPEC envelope rejects `schemaVersion < 1`. Injecting a version config proves the mechanism without changing the production envelope. |
| P4-D2 | Add `keys()` to `StorageAdapter` | Backup handling needs to enumerate app-owned keys; the approved interface couldn't |
| P4-D3 | Add `notice` to the persistence slice | The §9.4 banners need to know which recovery case happened and the backup key. `error` alone can't represent "recovered with backup". |
| P4-D4 | Errors as a discriminated union | Consistent with `OperationError`, serializable into store state, no `instanceof` pitfalls |
| P4-D5 | Destructive recovery actions only with explicit consent | Resolves "never overwritten or removed" against SPEC §9.4's Discard and Reset actions: nothing automatic, user-confirmed actions allowed |
| P4-D6 | Never delete backups automatically | Resolves "never sacrifice recovery data" against SPEC §9.1's "at most 3": the limit becomes a reported threshold |
| P4-D7 | Reuse an identical backup | A consequence of D6. Without it, each reload before the first save would back up the same data again and pile up backups. |
| M1–M5 | Byte-based import limit; non-strict envelope; UTC filenames; duplicate raw keys as a known limitation; bounded, safe error previews | Deterministic, testable behaviour; documented limitations instead of silent assumptions |

**Lesson (process):** reading the human's clarifications against the SPEC *before* coding found two real conflicts. Each resolution also had a knock-on effect (D6 → D7). Raising them one at a time cost two short questions; finding them mid-implementation would have meant rework or another undocumented deviation like P2's I-1.

**Implementation (test-first, 6 cycles; each cycle's tests were seen failing first):**
1. **Errors and storage:** `PersistenceError` union, bounded previews, memory adapter with failure injection.
2. **Envelope:** serialization and UTC filename.
3. **Validation pipeline:** steps 1–7; byte limit; reserved-ID scan; dangerous keys; duplicate-raw-key limitation documented by a test; hypothetical v2 migration config.
4. **Startup and recovery:** write-and-verify backups, collision suffixes, identical-backup reuse, never auto-delete, consent-only destructive actions.
5. **Store slice and controller:** persistence slice and framework-free persistence controller (autosave, import/export, external changes, consented actions).
6. **Platform:** localStorage adapter, `storage` events, file reading with a size pre-check.

**Final results** (2026-12-07; details in PLAN P4):
- 638 tests in 29 files (632 at the recovery closing, plus 6 M10 regression tests).
- `src/core`: 100% lines, 99.00% branches.
- `test:coverage`, `lint`, `typecheck`, `verify` and `git diff --check` all exit 0; untracked-file whitespace check clean.
- Dependencies and coverage thresholds unchanged since `f88609b`.
- **Mutation testing, final:** all 12 mutants detected by clean assertion failures; 0 crashes, 0 timeouts, 0 survived, 0 invalid.
- **Before the M10 regression test:** 11 clean detections and 1 crash (M10).

**Found during implementation**
- **Zod 4 silently skips `"__proto__"` record keys.** No issue is reported and the entry disappears from the output, whereas `constructor` and `prototype` are reported. A small probe found it before any code relied on the behaviour. It is handled with an explicit own-key scan, which implements approved rule I-1; this is not a new requirement. Mutant M01 proves the scan is tested.
- **Two test fixture or measurement errors**, fixed in the tests (justification in PLAN P4):
  - a non-loose fixture schema stripped data
  - Zustand's nested-`set` notification semantics double-counted a status transition
- **The P3 randomized suite timed out under coverage when run in parallel with the new 2 MB suites.** Diagnosis showed no slowdown when run alone (2.38 s → 2.48 s), so it got an explicit timeout with the assertions unchanged.
- **One coverage-ignore comment**, on an unreachable `return`, was replaced by restructuring `migrate()` so no unreachable code remains, rather than kept.

**Interruption incident**
- **What happened:** the first mutation run edited files **in the working tree** with a backup in the session scratchpad. When the session ended mid-run, mutant M10 was left in place, and the scratchpad that held its backup was later cleared.
- **Discovery:** the recovery review checked each mutation target against its expected original. It found the missing guard and a full suite that crashed on it.
- **Restoration:** the human approved restoring the one known line from SPEC §9.5 and the original intent.

**M10 regression test** (approved, narrowly scoped task, 2026-12-07)
- **Diagnosis, in an isolated copy:**
  - Without the guard, `scheduleSave()` re-enters itself through its own nested status update and leaks a timer each cycle, so pending saves double during long fake-time advances. That is why the heap ran out.
  - Running each test on its own, then bisecting by `describe` block, found which tests advance 10 s before their first assertion.
- **First fix was not enough.** Assertions placed only in the dedicated M10 tests still let other tests run away under the mutant, so the file kept crashing and RED wasn't clean.
- **What worked: assert the design invariants at their source, in the shared helper.**
  - *Startup never schedules an autosave* (SPEC §9.5).
  - *At most one autosave is ever pending*, checked by a store listener that runs before the controller's own.
  - Under M10 the whole file now fails in 325 ms with clear messages (e.g. "startup must not schedule an autosave: expected 2 to be +0", where the 2 is the leaked timer).
  - GREEN with the original code shows the invariants hold, so there was no production defect.
- **Results:** all 12 mutants cleanly detected; production code unchanged; no assertion weakened.

**Lessons**
- **Mutation testing must never touch the working tree.** Run it in an isolated copy, with a timeout per mutant, automatic restore with an integrity check, and a fingerprint of the real tree before and after. A backup in a session scratchpad doesn't survive the session.
- **Report crashes and timeouts separately from detection.** Before its regression test, M10 "failed" only by exhausting the heap, which is a weak signal: the suite gave no assertion explaining what broke. A crash is a finding about the tests, not a pass.
- **Fake-timer tests need bounded checks.** A test that advances time before its first assertion lets a timer leak grow until the process dies. Assert "what is scheduled" (`vi.getTimerCount()`) before advancing time. For runaway-prone code, check structural invariants in a listener that runs before the code under test, so the first violation stops the run.
- **A crash under one mutant can come from tests other than the one written for it.** Diagnose per test and per block before deciding where an assertion belongs.
- **Check the tool that classifies results too.** The first classifier mislabelled 11 results because of a regex that matched the wrong line. The labels were rejected and the run repeated, rather than reinterpreted by hand.
- **Probe third-party validation behaviour on security-relevant edges before relying on it.** One probe found the Zod `__proto__` gap; assuming would have let reserved IDs vanish silently on import.
- **Ask, then implement worked.** Reading the clarifications against SPEC before coding surfaced two conflicts (D5, D6) and a consequence (D7). Each was settled with one short question, with no rework and no undocumented deviation.

### P5 — Editor UI, properties, page settings, shortcuts (2026-12-07)

**Approved before implementation.** The plan went through two review rounds. The first fixed four contract gaps:
- **P5-D1:** `safeUrl` was scheduled for P8, but the P5 canvas and URL fields need it.
- **P5-D2:** the SPEC §9.7 import order (validate → confirm → replace) versus the P4 controller's single-step `importText`.
- **P5-D3:** P5 E2E runs on all three browsers, versus PLAN's "Chromium may be enough".
- **P5-D4:** React error boundaries don't catch errors thrown in event handlers.

The second round added seven correctness requirements (R1–R7), covering:
- StrictMode lifecycle
- nested interactive elements
- stale field drafts
- shortcuts while modals are open
- what a fatal error means for unsaved changes
- confirmations racing with background changes
- a single URL check

Checking those against SPEC found one more conflict: SPEC §7 says Esc deselects "always", which clashes with "no shortcuts while a modal is open". It was settled as P5-D5 (modals and popups take precedence) before any code was written.

**Lesson (planning):** UI integration plans hide the riskiest problems in *lifecycle and timing* (StrictMode double effects, pending dialogs, stale local state), not in the visible components. Asking "what happens if X changes while Y is open or pending?" for every async or modal interaction turned vague UI tasks into testable requirements.

**Implementation (9 cycles, test-first in core and platform; component tests alongside UI):**
1. **Core:** `clickAddPlacement`, `adjacentPlacement`, `patchAtPath`/`valueAtPath`, `safeUrl` (R7).
2. **Platform:** random IDs, system clock, Blob download.
3. **Provider:** StrictMode-safe lifecycle (R1), error boundary and `useEditAction` (R5), confirmations.
4. **Canvas:** renderers, icons, `NodeFrame` with sibling select target and toolbar (R2), library.
5. **Properties:** generated fields with present-bound drafts (R3), page settings.
6. **Toolbar, status bar, shortcuts** (R4).
7. **Persistence UI:** banners, consent dialogs with precondition snapshots (R6), backup management, import/export.
8. **Shell and E2E** on all three browsers, plus axe.
9. **Gates and documentation.**

**Final results** (2026-12-07; details in PLAN P5):
- `npm run verify` exit 0: 784/784 unit and component tests (638 baseline kept, +146), E2E 69/69 (23 × 3 browsers).
- `src/core` 100% lines, 98.92% branches; overall 98.24% lines.
- Dependencies, lockfile and coverage thresholds unchanged since `ebe98b7`; no `dangerouslySetInnerHTML`, no ignore comments, no `.only`/`.skip`.
- Only two pre-P5 tests changed, both placeholder replacements listed in PLAN.

**Found during implementation**
- **axe found a real defect the unit tests couldn't:** colour contrast. Our own hint grey and two AntD defaults (error red on the Delete button, select placeholder) failed WCAG AA. Fixed with one darker grey and two `ConfigProvider` tokens, not by relaxing the check.
- **E2E test-authoring issues, all in tests, not the app:** axe scanning a button mid-transition; an AntD Select locator matching its hidden a11y listbox; a one-shot DOM read racing React's re-render in Firefox. The race failed once in a full run and passed in the targeted run, so it was fixed with retrying assertions and then proven with 10 repeats per browser rather than accepted as "flaky".
- **Type-only mismatch:** `@axe-core/playwright` brings its own newer `playwright-core`, so its `Page` type differs from the pinned 1.57.0. Handled with one documented cast; no dependency changed. Raised for review alongside ADR-011.
- **jsdom and AntD in component tests:** `ResizeObserver` stub needed; AntD keeps closed modals and form messages in the DOM during leave animations; `findBy`/`waitFor` stall under fake timers. Handled with explicit timer advances and helpers that target the newest dialog and ignore leaving messages.
- **Icons polluted accessible names** (`role="img"` labels inside buttons) until marked `aria-hidden`.

**Final self-review** (requested by the human before the manual review) found two issues that all the green gates had missed. Both were fixed test-first (RED, then GREEN):
- **R3 stale draft after undo → redo.** The draft was tied to the `present` document by reference and only *hidden* when that changed. Snapshot history reuses document objects, so redo made the old base current again and the stale invalid value reappeared. The fix discards the draft instead of hiding it. The original R3 test covered undo and redo separately, never as a round trip.
- **SPEC §8.5 move buttons in the properties panel** were missing (only the node toolbar had them). Found by re-reading the SPEC section line by line against the UI.
- **Accepted as TD-1 (ADR-011):** the test-only axe `Page` type cast.

**Manual-review finding (human, browser dev console):** `` [antd: Divider] `type` is deprecated ``. An audit found four deprecated antd 6 APIs in P5 UI (`Divider.type`, `Space.direction`, `Alert.message`, the `List` component). All were replaced like-for-like; `List` became a plain `<ul>` because its suggested successor `Listy` is a virtualised list.
- **Why every gate was green anyway:** antd warns only in development builds, and E2E runs the production build. The component tests *did* trigger the warnings, but Vitest 5 hides console output of passing tests by default, and no test treated a warning as a failure.
- **Protection added:** `vitest.setup.ts` fails any component test that logs an `[antd…]` warning (RED: 27 tests; GREEN after the fixes; still detects a reintroduced `Divider type`). Nothing is suppressed.

**Lessons**
- **Run an automated accessibility check as soon as the UI exists.** Contrast problems came from library defaults that no component test looks at.
- **A single intermittent E2E failure is a finding.** Diagnose it (here, a non-retrying read) and prove the fix with repeats; never retry or skip it away.
- **Wait for state, not time, in E2E.** Every DOM-derived check should retry (`expect.poll`, web-first assertions); scans should wait for animations to finish.
- **Asking "what changes while this is open or pending?" paid off in implementation too:** R1, R3 and R6 each became small, concrete tests (zero writes under StrictMode, drafts tied to `present`, precondition snapshots), and no lifecycle bug surfaced in E2E.
- **Identity-based staleness checks need round-trip tests.** "Tied to object X" is only safe if X can never become current again; with snapshot history it can. Test A → B → A, not just A → B.
- **A warning nobody sees is not a passing check.** Library deprecations live in dev-only console output. When the test runner hides console output of passing tests and E2E runs a production build, every gate stays green. Turn warnings from the libraries you depend on into test failures, and look at the dev console once per phase.
- **Check deprecations against the installed version, not memory.** The AI-written UI used antd 5-era props (`direction`, `type`, `message`, `List`) that still work in antd 6 but are deprecated; the installed `.d.ts` files mark them `@deprecated`.
- **Re-read the SPEC sections a phase cites before declaring it done.** The task list in PLAN was paraphrased from SPEC and dropped "and properties panel"; tests written from the task list couldn't catch that.
- **AI assistance:** fast at generating the component, test and E2E scaffolding from the SPEC and refinements; it misjudged library behaviour several times (AntD's hidden listbox, animation leftovers in jsdom, timer interactions), each caught by running the tests rather than by reasoning.

**Final approval (human, 2026-12-07):** Phase 5 was reviewed (implementation report, final self-review, manual browser review), approved and committed as `c12de51` ("Complete Phase 5 editor UI, properties, shortcuts, and persistence wiring"; not pushed). The approval covers decisions P5-D1 to P5-D5, requirements R1–R7, the two self-review fixes, the manual-review antd correction with its test guard, and technical debt TD-1 (ADR-011). The productivity row in PLAN has no time figures because time was not measured.

---

### P6 — Drag and drop (2026-12-07)

**Approved before implementation.** Revision 1 (P6-D1 to D6) was approved directionally with seven refinements: invalid pointer targets must stay invalid, drop position consistency, keyboard navigation, the drag lifecycle for every control, library click versus drag, core validation, and regression tests. Revision 2 added P6-D7 (keyboard drags step through `dropSlots`, not geometry) and P6-D8 (innermost hit-testing, no nearest-target fallback).

**Lesson (planning):** "Validity only from core" was made literal: `resolveDrop` dry-runs `moveNode`/`addNode` instead of re-checking hierarchy rules, and a seeded property test proves the keyboard slot list reaches *exactly* the placements the real operations accept. Rule duplication between UI and core became impossible, not just tested.

**Implementation (test-first cycles):**
1. **Core:** `core/model/drop.ts` (`resolveDrop`, `dropSlots`). Its own module because `operations.ts` imports `placement.ts`; the dry run in `placement.ts` would create an import cycle.
2. **Pure feature helpers:** zone IDs, hit-testing and hit → slot, keyboard stepping, announcements, indicator position.
3. **Drag controller:** framework-free, tested against the real store (one entry per drop; cancel, no-op and invalid change nothing; snapshot guard; recompute on drop; cleanup on every path, including exceptions).
4. **UI wiring:** `EditorDndProvider` uses dnd-kit only for sensors, activation, the overlay and a11y attributes; drop zones are DOM attributes measured on each move.
5. **Lifecycle guards** on every document-changing control, the shortcuts and the import input; E2E on all three browsers.

**What AI assistance got right and wrong**
- Reading dnd-kit's source before designing (sensor key codes, the post-drag click swallowing, the Esc path) gave a design whose 12 new E2E tests passed on the first Chromium run.
- It missed that dnd-kit always renders its own `role="status"` live region, which broke an unscoped `getByRole('status')` E2E helper in all three browsers. The fix scoped the helper; the region stays.
- It used a 5 px activation distance where SPEC says 6 px. This was caught only by an explicit "check SPEC §8 against the build" pass, which also found three stale SPEC sentences. **Lesson:** a deliberate SPEC re-read after implementation is cheap and catches what tests cannot, because the tests encode the same assumption as the code.

**Results** (2026-12-07; details in PLAN P6): `npm run verify` exit 0; 910/910 unit and component tests (+126); E2E 105/105 (35 × 3 browsers); `features/dnd` 98.61% lines; dependencies, lockfile and thresholds unchanged.

**Human review and approval (2026-12-07):** a manual browser review passed all 13 checks. The human approved the implementation and all five reported decisions: the `core/model/drop.ts` location, the SPEC §8.2/§8.4 wording (including Tab cancelling a keyboard drag), the footer-scoped status-bar E2E query, the jsdom `scrollIntoView` stub with the per-file test timeout, and the handle/root-gap layout. Implementation commit: `49c8851` ("Complete Phase 6 drag-and-drop implementation"; not pushed). No manual-review findings needed correction, unlike P5.

### P7 — Responsive preview and preview mode (2026-12-07)

**Approved before implementation.** Revision 1 proposed P7-D1 to D8. The review asked for five refinements: whole-selector `:where()` with a scope contract and proof that AntD controls are unaffected; disabling the breakpoint selector during drags instead of assuming it can't be used; keeping 1280 × 720 and narrow-viewport coverage alongside the new 1920 × 1080 default; a consistent preview lifecycle (mounted-but-inert panels, the banner exceptions, both scroll axes clamped); and honest overflow claims. A final clarification fixed the breakpoint rule: one chosen inside preview is kept on exit.

**Lesson (planning):** "Impossible" states need a guard, not an argument. The first revision reasoned that a breakpoint change during a drag couldn't happen; the review asked for it to be prevented and tested, which cost two lines and a regression test.

**Implementation (test-first):**
1. **Core:** `core/export/baseStylesheet.ts`, pinned by 21 tests (scope contract, rule set, selector structure, safety).
2. **Preview UI:** breakpoint constants, `BreakpointSelector`, `PreviewBar`, `PreviewContent`; frame and preview branch in `Canvas`; preview header, hidden-and-inert panels, scroll and focus in `EditorLayout`; Esc-only shortcuts in preview; library items not draggable in preview. 16 integration tests with the real store, the drag provider and StrictMode.
3. **E2E:** 20 tests × 3 browsers at three viewports.

**What AI assistance got right and wrong**
- The store already had the UI slice from P3, so the feature needed no state work. Checking that first kept the plan small.
- **Design error caught by writing the test:** the approved plan wrapped `*::before` inside `:where()`, which CSS forbids (the whole selector would be dropped silently). Writing the selector-structure test exposed it; the rule now keeps the pseudo-element suffix outside and the deviation is reported.
- AntD `Segmented` looked like the natural control but adds a second tab stop; reading its source before using it led to the approved fallback.
- E2E authoring repeated a known P6 pitfall (pressing arrows before dnd-kit attaches its keyboard listeners) and used `check()` on visually hidden AntD radios. **Lesson:** shared E2E helpers (keyboard pick-up, choose-by-label) should be reused rather than re-written per spec.
- The first "oversized content" example (300 px padding at 375 px) didn't overflow, because the text wrapped. The test failing was itself evidence that the normal responsive behaviour works; the limitation test now uses the 400 px maximum.

**Results, first submission:** `npm run verify` exit 0; 947/947 unit and component tests (+37); E2E 165/165 (105 baseline + 60); new modules 100% covered; dependencies, lockfile and thresholds unchanged.

**Manual review round 1: not approved.** The human found the header toolbar clipped and overlapping the editor at common window sizes, a misaligned title, and a partly hidden footer status, none of which the 165 green E2E tests caught.
- **Root cause (reproduced before changing code):** AntD's `Layout.Header` has a fixed 64 px height and line-height. The two P7 controls made the toolbar wrap below ~1440 px. The two rows (66 px each, from the inherited line-height) were centred in 64 px: half above the viewport, half over the work area. The footer itself was never clipped; the Next.js dev indicator was drawn over it (dev server only).
- **Fix:** the header grows with its content (`height: auto`, `minHeight: 64`, `lineHeight: normal`), and the dev indicator moved to bottom-right. Two small changes; no redesign.
- **Lesson (testing):** role and visibility assertions (`toBeVisible`) pass for an element that is off-screen or painted over. Layout regressions need geometry: boxes inside the viewport and container, plus `elementFromPoint` hit-tests. The new `editor-layout.spec.ts` checks this at four viewports and failed 6/8 before the fix.
- **Lesson (process):** P7 changed the E2E default viewport to 1920 × 1080, the one size where the toolbar still fits. The narrower describe blocks tested the canvas, not the header. When a change adds chrome, check the chrome at the narrowest supported window, not just the feature.

**Manual review round 2: compact toolbar.** The header fix was confirmed. The human asked for a compact, three-group toolbar (title and icon-only history/node actions | device-icon width selector, centred | file actions and a primary Preview), on one row at 1920, 1440 and 1280 px.
- **Approach:** one shared `HeaderBar` layout for both modes; equal-growth side groups centre the selector without measuring anything in JS. Accessible names are kept through `aria-label` and icon labels, so no existing test selector changed.
- **What the gate caught:** the primary button style failed the existing axe tests (AntD's primary blue with white text is 4.1:1). After that fix, axe also failed on a *hovered* default button ("Exit preview" now sits under the pointer that clicked "Preview"): AntD's hover blue is 3.0:1. **Lesson:** a pure "styling" change can be an accessibility change. Keeping axe in the E2E suite caught both defects, which visual review had not. Fixing it with header-scoped tokens kept the change inside the requested scope; the app-wide hover colour is recorded as a pre-existing limitation instead of being changed silently.
- **Process slip:** I ran a screenshot script (a second production server) while `verify` was running. A timing-sensitive undo test failed once in Firefox. It passed 40/40 in isolation and in a clean full run. **Lesson:** never run extra load during a gate; when a failure appears, isolate and repeat before blaming or fixing anything.

**Manual review round 3: auto-fit canvas.** The human found horizontal scrolling of the fixed-width Desktop frame inconvenient and asked for an evaluation before any code.
- **Decision reversed with evidence:** P7-D2 had rejected transforms because they "distort dnd-kit pointer coordinates". Re-reading our own drag code showed that this was true of dnd-kit's sortable transforms, which we never used; our hit-testing compares on-screen rects with on-screen pointer positions, so it is scale-invariant. **Lesson:** record *why* a rule exists precisely enough to re-check it; an imprecise rationale ("transforms break dnd-kit") nearly kept a worse UX.
- **Approach:** transform + sizer + `ResizeObserver`, chosen over CSS `zoom` (re-lays out at scaled lengths, so wrapping could change) and a scaled iframe (cross-document drag and drop). The page is always laid out at its logical width, and an E2E test compares node positions ÷ scale at 100% and 54%.
- **Subtle ordering:** scroll restoration must see the new scale. The canvas applies it directly in its own layout effect (children's run first); the layout computes the same `fitScale` from a live measurement instead of reading React state, which would be one commit late.
- **A round 2 defect surfaced here:** a header tooltip in the wrapped header could cover and block "Preview" (AntD keeps hovered tooltips open). It was intermittent (2/15). My first regression test passed *without* the fix, so it proved nothing. I reproduced the failure under `--repeat-each`, then wrote a deterministic `elementFromPoint` test that fails without the fix in all three browsers. **Lesson:** a regression test only counts once it has been seen failing.
- **Test-design slips:** an overflow example too small to exceed the free space around the scaled frame, and measuring an indicator's padding box. Both were caught by reading the failure, not by loosening the assertion.

**Results after round 3:** `npm run verify` exit 0 (run alone); 963/963 unit and component tests; E2E 249/249; coverage 98.37% lines; dependencies, lockfile and thresholds unchanged.

**Final approval (human, 2026-12-07):** the manual browser review passed. The human explicitly approved Phase 7, including the compact toolbar, responsive preview mode and auto-fit canvas scaling (P7-D1 to P7-D9, the breakpoint clarification, the three manual-review rounds and the three approved assertion changes). Committed as a single commit, "Complete Phase 7 responsive preview, compact toolbar, and auto-fit canvas" (not pushed). After the pre-publication email rewrite its hash is `403b2dc`, as cited in PLAN. Unlike P6, P7 needed three post-implementation review rounds. **Lesson:** the automated gate proved behaviour, but only the human looking at real windows found the layout and usability problems; geometry and scale tests now guard what was found.

**Results after the round 2 refinement:** `npm run verify` exit 0; 952/952 unit and component tests; E2E 195/195; coverage 98.39% lines; dependencies, lockfile and thresholds unchanged.

**Results after the round 1 correction** (2026-12-07; details in PLAN P7): `npm run verify` exit 0; 947/947 unit and component tests; E2E 189/189 (165 + 24 layout); coverage unchanged (98.38% lines); dependencies, lockfile and thresholds unchanged.

### Post-P7 — Portfolio publication and the phase-review skill (2026-12-07)
Not a PLAN phase. Covers the work between P7 and P8, each step approved separately by the human.

**Publication.** Added a README, screenshots and the MIT license, and renamed the visible application title to "Visual Website Builder" (approved). Before the first public push, the commit email was rewritten to a GitHub noreply address with a tested, reversible procedure: backup bundle, an old-to-new hash map checked commit by commit, and only exact matches of the old address changed. File contents, messages, dates and co-author lines were unchanged. Only `main` was pushed.

**Phase-review skill (ADR-012).** Validated before any real use, with real non-interactive invocations and disposable repository copies for anything that needed a defect or a modified skill:

| Check | Result |
|---|---|
| Discovery and explicit invocation | The skill is listed at session start; `/phase-review` runs it |
| No model invocation | A plain request for a phase review made 0 skill calls |
| Invalid input: empty, `42`, `abc`, `7; touch …` | BLOCKED with usage. The injected command never ran. |
| Unstarted phase (P8) | BLOCKED: nothing to review |
| Negative control (copy with a simulated P8 in progress) | FAIL. All four seeded defects found at the right `file:line`: incomplete escaping (Critical), an unapproved dependency, a skipped security test, an unjustified suppression |
| Completed phase (P6), unchanged skill | PASS on historical evidence, with the current working tree labelled "not verified" |
| Repository integrity | Byte-identical before and after every run (HEAD, refs, status, SHA-256 of every file) |
| Enforcement probe vs control | Edit and Write blocked only because of the skill's restriction. Bash writes not blocked. |
| Independent P7 review (fresh session, human-run) | PASS. Full `npm run verify` on `86e2ae2`: exit 0, 963/963 unit, 249/249 E2E (83 per browser), coverage 98.37% lines. Findings F1–F7 resolved or deferred (PLAN, "Post-P7 changes"). |

**Corrections after validation (v1 revision):**
- The base commit is now the parent of the phase's first commit. One run had used the previous phase's implementation commit.
- Later commits up to HEAD that touch the phase's files are reviewed too.
- Pre-flight and post-flight integrity checks were added.
- Stopping a running process now needs approval. The independent review had stopped a dev server, with approval.
- Output redirection to files is no longer allowed. Two runs had tried to write logs to a temporary directory.
- Ignored artifacts are expected, and the report gains Environment actions and Artifacts changed sections.

The revised skill was re-checked in a clean copy: correct P6 base, BLOCKED on invalid input, and the new report sections present.

**Lessons:**
- **Prove which restriction applies.** "Permission denied" for Write looked like enforcement, but only a control run without the restriction showed that the skill's setting caused it. Bash still mutates, so the documentation says "instructions" where nothing enforces it.
- **A test that passes on its first run is only a regression guard.** The independent review found a real gap (F1). The new test passed immediately, which shows the behaviour already existed, not that the test is sensitive. An explicit "not inside an inert panel" assertion was added so the test checks the behaviour it claims.
- **Independent review needs a separate session.** The implementing agent's context biases what it checks. A fresh session, started by the human, made the P7 review meaningfully independent.
- **Reviews are samples.** Two runs over the same phase each found a valid issue the other missed. The skill improves consistency, not completeness.

**Intermittent E2E failure during the follow-up.** The first follow-up `verify` failed (exit 1, E2E 248/249), and was recorded as a failure rather than retried until green. Cause:
- dnd-kit attaches its keyboard listener in a `setTimeout(0)` after announcing the pick-up.
- The P6 lesson ("wait for the announcement") was not enough. An in-page probe showed the announcement rendering before the listener in every run.

Fix (approved, test-only):
- one shared `keyboardPickUp` helper with a `setTimeout(0)` ordering barrier
- repeat runs passed 150/150 and 930/930 across the three browsers
- the full `verify` passed: exit 0, 965/965, 249/249

**Lesson:** a readiness signal must come from the thing that consumes the input (the listener), not from a side effect of the same event (the announcement). Repeats support a fix but cannot prove a race is gone; reading the library source gave the proof.

**Deferred:**
- two P6 test gaps, in PLAN P10 with acceptance expectations: Tab during a keyboard drag, and a drop at a middle index of a non-empty Section
- a `PreToolUse` hook to block mutating commands during a review
- server detection in non-interactive runs (process listing was denied, and the report said "unknown")

---

### P8 — Secure HTML export (2026-12-07 to 2026-12-08)
**Built:**
- **Core:** `escapeText` and `escapeAttr`; `toHtml` on every component definition (P8-D1); `serializeHtml`, a pure, deterministic string builder.
- **Shared constants:**
  - `PAGE_DEFAULTS`, applied to both the canvas frame and the export's `body` (P8-D2)
  - `BUTTON_BASE_CSS` (P8-D3)
- **UI:** an "Export" menu with JSON and HTML.

**Decisions:**
- P8-D1 to P8-D8 and the SPEC edits were approved before coding.
- One more decision came up during implementation: the "Export" menu. A third labelled button broke the approved P7 header layout, and the human chose the menu over icon-only buttons or relaxing the layout tests.

**Surprises and lessons:**
- **Measure before deciding parity.** A probe of the production build showed that canvas content inherited the editor's Ant Design font, 14 px and `rgba(0,0,0,0.88)`, while `<body>` was Times. A naive export would have looked wrong. Making both use one constant (P8-D2) turned "visually matches the canvas" into something a test can check: computed styles and boxes are equal in three browsers.
- **Security tests must be shown to fail.** A mutation check in a disposable copy caught 8 of 9 deliberate breaks through the security suite. The ninth (not escaping `'`) is not exploitable because every attribute is double-quoted, and the `escape` unit tests catch it. This proves the suite can fail; it still covers only the specified corpus.
- **Test-harness bugs dominate first runs.** None of the first failures in the security and E2E suites were product defects: a doctype check, a stylesheet slice, a download without an `.html` extension (Chromium opened it as text), a wrong Undo precondition, and Firefox not reporting the `file:` navigation as a request. Each was fixed by reading the failure, never by loosening an assertion.
- **A new header button is a layout change.** The P7 layout tests, which check one row and a selector centred to 1 px, caught it immediately. It became a human decision, not a test edit.

**Open: full `verify` not passing.**
- Two attempts failed. The second failed on intermittent Firefox timeouts in the new spec, after the download was saved, and on the typing-burst undo test.
- Diagnosis found:
  - Firefox context-teardown hangs and an axe `page.evaluate` timeout, both in unchanged specs
  - more failures with P8's extra tests than without them in a Firefox-only A/B
  - no reproduction in isolation
- **Likely cause:** machine load (macOS 13, frozen browser builds; risk R1). Not proven.
- Fewer workers or longer timeouts need human approval.
- **Update (2026-12-08):** with the human's approval, one run of the full `verify` chain used 2 E2E workers, a command-line override only. It passed: exit 0, 1240/1240, E2E 267/267, 98.42% lines. This is consistent with load, but the root cause is still unproven, and the default worker count may still fail intermittently on this machine.
- **Manual review found a Button parity regression (2026-12-08).** The export stretched the Button across a stretching Section. The automated parity test missed it because it compared the export with *preview*, which had the same defect: preview and export render the Button as a direct flex item, while the edit canvas wraps it in a NodeFrame `div`. Lesson: a parity test needs the right reference. The new regression test compares each button's own size in edit mode, preview and export. The fix: `fit-content` width and height in the shared `BUTTON_BASE_CSS`. Verification after the fix, with 2 workers: exit 0, 1240/1240, E2E 270/270.
- PLAN P8 has the full record.

**Review and approval (2026-12-08):**
- The independent `/phase-review 8` (fresh session) passed, with F1–F5 (one Medium, the rest Low). The targeted follow-up after the Button fix passed, with N1–N3 (all Low).
- **Human decisions:**
  - **F1:** the 2-worker local verification is the P8 gate. The default configuration is unchanged, and the default-worker instability is documented as unresolved.
  - **F5:** the manual retest after the Button fix passed.
  - **Deferred:** F4 and N3 (optional tests, P10), and E1, configurable Button width.
  - **Approval:** Phase 8 formally approved.
- **Lesson:** the human's manual review found the one product defect that a 1240-unit, 267-E2E suite missed, because the parity test compared two views with the same bug. Keep a human look at real output as part of every phase gate.

**AI assistance:**
- **Helped:** turning SPEC §11 tables into tests; the corpus × field matrix; the mutation script; the parity probe.
- **Misled:** I first assumed the header could take another button. I also wrote several assertions with harness bugs, all caught on the first run.

### P9 — Inspector (2026-12-10)
**Built:**
- **Core:** `Issue` (Zod) and the `InspectorProvider` interface, with the future LLM boundary documented in comments only; `contrast.ts`; `rendering.ts`; the 12 SPEC §12.3 rules; `createRuleBasedProvider`.
- **State:** the `inspector` slice with a store-side stale guard and a `failed` flag; `inspectorController.ts` (debounce, abort, race rules, disposal).
- **UI:** "Properties" and "Inspector (n)" tabs in the right panel; issues grouped by severity; activation selects and scrolls.

**Decisions:**
- P9-D1 to D8 and the refinements (D2′, D3′, D3″, D7′, D8′) were approved before coding.
- During implementation: the human required that a failed manual Run never looks current (the `failed` flag), and chose to fix heading sizes in the shared base stylesheet after the parity test found the WebKit `h1` difference.

**Surprises and lessons:**
- **Check rendering assumptions in real browsers before building on them.** The plan assumed browser-default heading sizes. The parity test, written before the rules, showed that our frozen WebKit still applies the legacy "h1 inside `<section>`" rule, so a default `h1` was 21px there and 28px elsewhere, in all three views. That was a cross-browser rendering difference in the product, not only an inspector input. The fix made one table the source for both rendering and analysis.
- **Redundant guards hide untested code.** The controller first checked run id, abort flag and disposal. A mutation check showed each could be removed with every test still green, because each covered for the others. One identity check (`current === controller`) is simpler, and each of its mutants is now detected.
- **Background work breaks "nothing changed" tests.** Four existing tests compare the whole store state by identity. The inspector legitimately updates its own slice in the background, so those tests now let it settle before taking their baseline; their assertions are unchanged.
- **WebKit on macOS has its own keyboard and focus model:** a click does not focus a button, and Tab skips buttons unless the user enables it (Option+Tab otherwise). The E2E tests now encode the platform's real behaviour instead of assuming Chromium's.
- **Avoid timing the test has to reproduce.** One of my panel tests failed twice under coverage load: activation scrolled in a `requestAnimationFrame`. The frame bought nothing, because the node's element already exists before selection. Scrolling synchronously removed the timing from both product and test.
- **A failing gate is not automatically your regression.** Gate attempt 1 failed once in an unchanged Firefox import test. Running the same 30 repeats on the P8 commit, built from a `git archive` copy, gave the same 1/90 rate and the same snapshot, so P9 did not cause it. It is recorded as a pre-existing flake; nothing was changed to hide it.

**AI assistance:**
- **Helped:** turning the rule table into boundary tests; independent contrast references (computed by script, not recalled); the race-condition test matrix; the baseline A/B.
- **Verification:** the 2-worker gate passed once, on attempt 3 (exit 0; 1365/1365; 98.5% lines; E2E 291/291). Attempt 1 failed on a pre-existing Firefox flake; attempt 2 failed on my rAF-timed panel test.
- **Independent review: FAIL (2026-12-10).** The unit gate failed in 2 of 3 review runs (F1). My "26 consecutive passes" was true but not representative: one passing streak is not evidence of stability under varying machine load. F3 (a superseded run could still end `running` or report failure) was fixed test-first. F1 was only partly fixed: splitting the panel tests cut most of the file's cost, but the first full-editor render still exceeds 5 s under coverage load, as it does in existing full-editor test files, which carry a 15 s per-file timeout. The human approved that existing convention for this file only; afterwards 3 consecutive coverage runs and one full 2-worker chain passed (exit 0; 1367/1367; E2E 291/291). That is evidence of passing runs, not of guaranteed stability.
- **Independent follow-up review: PASS (2026-12-10).** F1–F3 verified; nothing weakened; the approved 2-worker chain passed on the current tree (1367/1367; 98.5% lines; E2E 291/291). One Low finding, R1: SPEC §12.2 described aborting only at run start, not the F3 supersession at scheduling time. The human approved the reviewer's wording; resolved as a documentation-only SPEC edit. Lesson: a behaviour fix made after review also needs its SPEC sentence, or the spec silently lags the code.
- **Lesson:** measure test cost under the gate's real load and compare with the existing suite *before* claiming stability. The JSON reporter made the cold-start pattern visible in one pass.
- **Misled:** I assumed browser-default heading sizes were uniform; I deferred a scroll to the next frame without need; I first wrote overlapping guards; I left an un-awaited async `act` in a test setup; I first wrote a tautological "self-check" test for the source scan (removed and replaced by a planted-violation check); I overstated unit-gate stability from one passing streak (review F2).

**Review and approval (2026-12-10):**
- The independent `/phase-review 9` failed (F1 High, F2 Medium, F3 Low). After the approved remediation, the follow-up review passed with R1 (Low, SPEC wording; resolved) and R2–R3 (Info).
- **Human decisions:** the 15 s per-file timeout in `InspectorPanel.test.tsx` only (F1); the R1 SPEC wording; the manual browser review passed.
- **Still open:** unit-gate headroom under load, default-worker E2E instability, the Firefox import flake, the Image select-target axe finding (P10 candidate), and earlier deferrals (E1, P8 F4/N3, P7 F4/F5).
- **Approval:** Phase 9 formally approved.

---

### P10 — Hardening: E2E, accessibility, performance, cross-browser (2026-12-10 to 2026-12-11; accepted)
**Built:**
- **Tests:**
  - `perf.spec.ts` (next-paint approximation, Event Timing comparison, LCP), using a 200-node fixture
  - `a11y.spec.ts` (full axe matrix)
  - `keyboard-journey.spec.ts`
  - `no-network.spec.ts` (request recorder, observation only)
  - `drag-drop-gaps.spec.ts` (P6 gaps)
  - `edge-cases.spec.ts` (§13 E9 on the canvas, E10)
  - `renderScope.test.tsx`
  - the deferred P7/P8 unit tests
- **Fixes:**
  - re-render scope: `NodeFrame` memo, and `EditorDndProvider` reads `present` only during a drag preview
  - select-target names contain the full visible text
  - the broken-image placeholder
  - breakpoint radio labels

**Decisions:** P10-D1 … D11 (plan revision 2). During implementation, the human approved the perf fix, chose to stop the flake investigation at 90 repeats, and chose to rerun the gate unchanged instead of moving perf out of it.

**Surprises and lessons:**
- **Measure before optimising, and the first measurement may fail.** The 50 ms target failed in every browser on the baseline. Profiling showed every edit re-rendered all 200 frames and their drag handles, which is much more than the frame that changed. Narrowing two subscriptions fixed it. A render-count test (red, then green, then mutation-checked) protects the fix better than timings do.
- **A latency number depends on its definition.** Our approximation (rAF + MessageChannel after the DOM change) and Chromium's Event Timing, which includes presentation, differ by 16–32 ms for text edits. Edit p95 by Event Timing is 56 ms even when the approximation reads 24 ms. Both are reported; neither is hidden.
- **Latency assertions and parallel test runs conflict.** Isolated, every browser passed with a wide margin. In the 2-worker gate, p95 reached 50–87 ms in some browsers. The threshold was not relaxed and the test was not excluded; the conflict is left for a human decision.
- **"Label in name" is broader than the original finding.** The Image case led to the general rule (the accessible name contains the full visible text), which also caught long headings. axe also found an AntD case: a tooltip's `aria-describedby` turns an icon-only radio into "label-title-only".
- **Keyboard tests expose widget timing.** rc-menu moves focus one frame after the key press. Pressing ahead exported the wrong format in Firefox. Waiting for focus before each key fixed the test; it was not a product defect.
- **Not reproducing a flake proves little.** 90 targeted repeats passed, then the same flake reproduced in a gate run. It is recorded as unresolved.

**AI assistance:**
- **Helped:** the measurement harness and its statistics; CPU profiling of a scratch build; mutation checks of each fix; probing AntD behaviour in throwaway scripts before encoding it in tests.
- **Misled:**
  - I first used `catch(() => false)` in a focus helper, which turned an ambiguous locator into "never reached".
  - I assumed ArrowDown enters the AntD menu.
  - My first menu-navigation loop pressed keys ahead of focus.
  - A stale probe server on a shared port silently served an old build until I checked the process list.
- **Verification:**
  - Isolated evidence run: passed (39/39).
  - Approved gate: failed in both P10 runs (perf under load ×2; the import flake once; a test race that is now fixed).
  - No stability claims are made.

**Metrics:**
- Unit: 1367 → 1433 tests.
- E2E: 291 → 354 tests.
- Coverage: 98.50% → 98.56% lines, 91.37% → 91.58% branches.
- Time is not logged.


#### P10 follow-up (2026-12-11, after the independent review)
**Built:** the properties-panel render-scope fix (F6, test-first, with `renderScope.test.tsx` in `properties/`); the `openedDialog()` test helper for the AntD dialog opening race (F7); the two-stage E2E gate (`e2e:functional`, then `e2e:perf` with one worker); and doc corrections R4, R5, R7 and R8.

**Decisions (human):** the gate split was approved in principle with perf mandatory and thresholds unchanged. NFR-1 is not declared met on the approximation alone. WebKit LCP, the Export-menu ArrowDown behaviour and `EditorLayout.tsx:66` are accepted limitations. F2 and F4 were approved after the fact.

**Surprises and lessons:**
- **Event Timing's breakdown finds what a single number hides.** `processingStart`/`processingEnd` split the 56 ms into handler work and presentation. The handler work (~14 ms per keystroke, even on a 2-node page) led to the real defect: every edit re-rendered all 19 property fields.
- **Count renders with React's own flag, not prop identity.** My first commit trace compared fibers with their alternates and blamed the whole app, because bailed-out subtrees keep stale alternates. Using the `PerformedWork` flag, and descending only into fibers that were actually cloned, gave the true scope.
- **A fix can be real and still not move the headline number.** The A/B shows padding edits fell below 16 ms by Event Timing, while text edits stayed at 56–64 ms. That residual is presentation delay with an idle main thread, so it was not ours to fix in React.
- **Stable is not settled.** AntD dialogs sit still, invisible, for a few frames before the zoom starts. Playwright's stability check passes on that static box, and the click then lands where the shrinking button no longer is. Reproducing that on purpose (5/5) was more convincing than 100 passing stress repeats.
- **React Compiler lint rejects closures that mutate captured variables inside `useMemo`.** A module-level snapshot factory with the same behaviour passes without a suppression.

**AI assistance:**
- **Helped:** scratch diagnostics (an Event Timing breakdown, a CPU profile, a DevTools-hook render trace, Long Animation Frames, frame-by-frame dialog geometry); test-first fixes with mutation checks; a same-machine A/B instead of comparing numbers across days.
- **Misled:**
  - the first render attribution (prop-identity heuristic), corrected before acting on it;
  - expecting the F6 fix to fix Chromium's text-edit Event Timing, which the A/B disproved;
  - running unit tests while my own dev and production servers were up, which caused 2 load timeouts (re-run clean: 1437/1437).
- **Verification:** the follow-up gate passed once (exit 0, 535 s: 1437 unit, 342 functional E2E, 12 perf). Chromium NFR-1 by Event Timing is 64 ms, so it is **not verified**. One passing run is not a stability claim.

**Metrics:** unit 1433 → 1437; E2E unchanged at 354 (342 + 12); coverage 98.56% → 98.57% lines, 91.58% → 91.65% branches. Time is not logged.

**Human decisions on the follow-up (2026-12-11, round 2):**
- Chromium NFR-1 is an **accepted known limitation, not a verification**: Event Timing p95 64 ms exceeds the unchanged 50 ms target, and the root cause is unknown. GPU/raster tracing is deferred, and P11 re-measures.
- The both-measures rule (PRD NFR-1/2) is approved.
- The AGENTS.md commands-table update is approved.
- P11 CI policy: perf runs with one worker and zero retries, functional E2E may retry, and both stages are mandatory.
- F7 is accepted as a test synchronization improvement, with the original failure's root cause still uncertain.

**Lesson:** accepting a limitation explicitly, with the number and the unknown cause on record, is different from weakening the requirement. The target, the measurement rule and the failing value all stay visible.

**Documentation deliverables:** `docs/PERFORMANCE.md` (the performance case study) and a README "Performance & Engineering Quality" section. While writing them, a re-check of the logged runs found two overstatements in my own PLAN text: padding edits were below 16 ms in **3 of 4** runs, not 4 of 4, and the pre-fix input delay was 0.1 ms, not ≈ 3 ms. Both were corrected with the human's approval, and the original wording is noted. **Lesson:** a case study written for an outside reader is a useful audit. Re-deriving every number from the raw logs caught errors that a re-read of the summary did not.

**Final approval (human, 2026-12-11):** the human completed the manual browser review (no per-check details were recorded, so none are claimed) and formally accepted Phase 10 as complete, with the documented limitations. Chromium NFR-1 stays unmet against the 50 ms target. P11 keeps the performance re-measurement and the zero-retry performance policy. The human approved the commit "Complete Phase 10 hardening, performance optimization and verification" (not pushed).

### P11 — CI, deployment and final report (2026-12-11; signed off)

**What happened**
1. **Preflight before any external action:** repository identity and visibility, the exact commits to publish, a secret and private-data scan, a fast-forward check, Playwright compatibility, and the Vercel CLI status. The human then approved five decisions (P11-D1 to D5).
2. **Publishing:** the P10 commit and two scoped P11 commits (the CI workflow, then the base-URL override) went to `main` as fast-forward pushes. The first P11 push was **rejected**, because the `gh` token lacked the `workflow` scope. Nothing was partly published; the human refreshed the token.
3. **CI went green on the third run.** Each failure was investigated before any change, and neither fix touched a test:
   - **Run 1:** the warnings-as-errors build check caught Next's "No build cache found" notice. Next's source shows it is printed on CI whenever `.next/cache` is missing. Fixed with the documented cache, plus an exemption for exactly that notice (human choice among three options).
   - **Run 2:** 27 Firefox tests crashed the page on every attempt, while Chromium and WebKit passed. The traces showed no failed assertion, only "Page crashed", and the pattern matched an open upstream regression in Firefox 159 (Playwright 1.65.x). The human approved pinning CI to 1.64.1.
4. **Branch protection** was applied only after the first green run, using the check names read from the API, then read back.
5. **Deployment:** the human imported the repository into Vercel. The deployed commit was confirmed through Vercel's GitHub commit status. Every functional test passed against the production URL. The performance stage failed one test (WebKit undo 55 ms), which is recorded, not re-run.

**Decisions:** P11-D1 to D9 (PLAN P11); ADR-013 and its two amendments. In P11-D8 the human accepted the four further latency findings as limitations, keeping the conservative p95 reading. In P11-D9 the README screenshots were re-captured from the deployment, because they predated the Inspector.

**Lessons**
- **A strict gate earns its keep on day one.** The warnings-as-errors check failed on its first run. The fix was to understand the warning, then make the narrowest exemption and record it.
- **"Latest" and "current" are different things.** The newest Playwright crashed one browser. A pinned, slightly older release with a recorded reason (and an exit condition) is better evidence than a red pipeline or a skipped browser.
- **Measure in more than one environment.** The Chromium edit-latency finding reproduced on Linux CI with newer Chromium, so it is not a quirk of the development machine. Other numbers moved between environments, sometimes past the threshold. Single runs cannot separate noise from regressions.
- **Some actions need the human's credentials.** The token scope and the Vercel import could not be delegated, and should be planned as human steps.

**How AI assistance helped or misled**
- *Helped:* reading Next's source to explain the build notice, extracting failure signatures from about 4,000 lines of CI log and from traces, and keeping evidence per environment.
- *Misled or needed correction:* the first workflow used YAML anchors, which were replaced with explicit steps before the push. The first plan assumed a plain push would carry the workflow file, but the token scope blocked it.

**Final approval (human, 2026-12-11):** the human signed off the Phase 11 deliverables and the accepted limitations. PR #1 was merged as `d817437`. CI on `main` passed both required checks (run 48648982169), and Vercel deployed that commit to production. This completes the P0–P11 roadmap.

---

## 5. Practical learning outcomes (template per phase)
```
### Pn — <title> (<date>)
What happened:        …
Decisions / ADRs:     …
AI helped with:       …
AI got wrong / rework: …
Human corrections:    …
Evidence summary:     …
Lessons:              …
```
