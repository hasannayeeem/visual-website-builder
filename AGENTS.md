# AGENTS.md — Shared instructions for coding agents

These are the canonical repository rules for **every** coding agent (Claude Code, Codex, others) and for human contributors. Agent-specific notes go in agent-specific files; [CLAUDE.md](./CLAUDE.md) is one, and it imports this file rather than duplicating it.

## 1. Project in one paragraph
This is an AI-Assisted Website Builder & Inspector: a client-side visual editor (Next.js App Router, TypeScript, Ant Design, Zustand, dnd-kit, Zod).
- **Editing:** authors compose pages from Heading, Text, Image, Button and Section components (Sections at the root, leaves inside Sections, no nesting), edit properties, and undo/redo.
- **Preview and storage:** preview at desktop, tablet and mobile widths; autosave to localStorage; import/export JSON.
- **Output:** export secure standalone HTML, and inspect the page for accessibility, SEO and design issues with a rule-based engine.
- **Constraints:** no auth, no database, no paid LLM.

## 2. Source documents and precedence
| Document | Role |
|---|---|
| [docs/PRD.md](./docs/PRD.md) | What and why: FR-x, NFR-x (measurable targets, the single source of thresholds), US-x |
| [docs/SPEC.md](./docs/SPEC.md) | How: architecture, data model, history semantics (§6.2), validation pipeline (§9.3), export security (§11) |
| [PLAN.md](./PLAN.md) | Order of work, current phase, acceptance criteria, evidence |
| [docs/learning-log.md](./docs/learning-log.md) | ADRs, workflow, lessons, productivity metrics |

If the code and SPEC disagree, or SPEC and PRD disagree, **stop and ask** (see §8). Never resolve a conflict silently.

## 3. Stack and approved dependencies
This list is canonical. **Adding, removing or replacing any package requires human approval**, and the decision is recorded in the learning log.

| Kind | Packages |
|---|---|
| Runtime | `next`, `react`, `react-dom`, `antd`, `@ant-design/icons`, `@ant-design/nextjs-registry`, `zustand`, `zod`, `@dnd-kit/core`, `@dnd-kit/sortable`, `@dnd-kit/utilities` |
| Dev: language | `typescript`, `@types/node`, `@types/react`, `@types/react-dom` |
| Dev: lint/format | `eslint`, `eslint-config-next`, `prettier`, `eslint-config-prettier` |
| Dev: unit/component | `vitest`, `@vitest/coverage-v8`, `@vitejs/plugin-react`, `jsdom`, `@testing-library/react`, `@testing-library/user-event`, `@testing-library/jest-dom` |
| Dev: E2E/a11y | `@playwright/test`, `@axe-core/playwright` |

- **Explicitly not approved** without discussion: immer, nanoid/uuid (use `crypto.randomUUID`), lodash, CSS frameworks, state/DOM sanitizer libraries, any LLM SDK.
- **Tooling:** Node.js ≥ 20 LTS and npm (the lockfile is committed).

## 4. Commands
These are created in P1. Until then they do not exist.

| Command | Purpose |
|---|---|
| `npm run dev` | Dev server |
| `npm run build` / `npm run start` | Production build / serve |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run lint` | ESLint, including the layer-boundary rules |
| `npm run format` / `npm run format:check` | Prettier write / check |
| `npm run test` | Vitest (unit + component) |
| `npm run test:coverage` | Vitest with v8 coverage and enforced thresholds (NFR-7) |
| `npm run e2e` | Playwright, all three browsers, against a production build |
| `npm run verify` | `format:check` → `lint` → `typecheck` → `test:coverage` → `build` → `e2e` |

## 5. Repository layout
Full layout and rationale: SPEC §2. Summary:
```
src/core/       pure TS domain logic (only zod): model, components, registry, style,
                history, persistence, export, inspector
src/state/      zustand/vanilla store
src/platform/   browser adapters (localStorage, files, storage events)
src/features/   React + AntD UI (editor, renderers, dnd, shortcuts, inspector, persistence UI)
src/app/        Next.js routes and providers
tests/e2e/      Playwright
docs/           PRD, SPEC, learning log
```

## 6. Conventions
- **TypeScript:**
  - `strict: true` and `noUncheckedIndexedAccess: true`.
  - No `any`, and no non-null `!` assertions without a justifying comment.
  - Avoid `as` casts on external data; validate with Zod instead.
- **Types come from Zod** (`z.infer`). Don't hand-write duplicate interfaces for schema-backed data.
- **Exports:** named only; default exports only where Next.js requires them (`page.tsx`, `layout.tsx`).
- **File naming:**
  - `camelCase.ts` for modules
  - `PascalCase.tsx` for React components
  - `*.test.ts(x)` next to the source
  - `tests/e2e/*.spec.ts` for E2E
- **Errors:** core functions return `Result<T, E>` for expected failures (validation, placement, storage). Throw only for programmer errors.
- **Determinism:** time and IDs are injected (`clock`, `ids`). Core never calls `Date.now()` or `crypto` directly.
- **Comments:** explain *why*, not *what*. Reference spec sections where helpful (`// SPEC §6.2`).
- **Formatting:** Prettier defaults plus `singleQuote: true` and `printWidth: 100`.

## 7. Architectural constraints (non-negotiable without approval)
1. **Layer boundaries** (SPEC §2.2): `src/core/**` imports no React, Next, AntD, dnd-kit, zustand or DOM APIs. This is lint-enforced.
2. **Hierarchy:** Sections only at the root, leaves only inside Sections, no nested Sections. All placement decisions go through `canPlace` (SPEC §3.4).
3. **One edit path:** every user-initiated document change goes through `applyEdit` and a pure operation. History behavior follows SPEC §6.2 exactly; replace actions (load, import, reset) clear history.
4. **Registry-driven components:** component behavior lives in `core/components/<type>/definition.ts`. React renderers and icons live in `features/` and are typed as exhaustive `Record<ComponentType, …>`.
5. **One style mapping:** props become CSS only through `propsToStyle` and the `cssValues` serializers (SPEC §4.4, §11.3).
6. **Validation pipeline:** every external document (storage, file import) goes through SPEC §9.3 in order. Never overwrite stored data that failed validation without explicit user consent.
7. **Export security:** no `dangerouslySetInnerHTML` anywhere; context-specific escaping; URL allowlist; no scripts in exported HTML (SPEC §11).
8. **No secrets client-side:** no API keys in client code, `NEXT_PUBLIC_*` variables or browser storage. Any future LLM integration is server-side only (SPEC §12.4).
9. **No network in core flows** (NFR-11).
10. **No speculative abstractions:** build what PLAN's current phase requires; extension points are only those named in SPEC §15.

## 8. Human approval checkpoints
Stop, summarize and wait for explicit human approval **before**:
1. starting a PLAN phase, and before marking a phase complete (present the evidence)
2. adding, removing or upgrading a dependency (major versions) — see §3
3. changing a schema, `schemaVersion` or migration
4. deviating from SPEC or PRD, or editing either document's decisions
5. any `git commit`, `git push`, branch or PR operation, or deployment
6. deleting files or data that were not created in the current task
7. weakening a test, coverage threshold, lint rule or NFR target

## 9. Testing rules
- `core/` changes are **test-first**: write or extend failing tests, then implement.
- Every bug fix adds a regression test.
- Every SPEC §6.2 history row and every SPEC §9.3 pipeline failure path has a dedicated test.
- E2E selectors: prefer roles and labels; otherwise use the `data-testid` convention (SPEC §14.2).
- Never use `test.skip`, `.only` or snapshot updates to make a run green without approval.

## 10. Definition of done (per task and per phase)
- [ ] Acceptance criteria for the PLAN phase are met.
- [ ] `npm run verify` passes, or the subset available in that phase as listed in PLAN.
- [ ] Coverage thresholds are met (once enforced).
- [ ] No new lint or type suppressions without a justification comment.
- [ ] SPEC and PRD are still accurate; any deviation is approved and documented.
- [ ] PLAN.md progress and evidence are updated with real command output or numbers. **Never claim an NFR or result without evidence.**
- [ ] The learning log entry for the phase is updated (decisions, lessons, metrics).
