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
