# Product Requirements Document — AI-Assisted Website Builder & Inspector

| Field | Value |
|---|---|
| Status | Draft for review (Phase 0) |
| Last updated | 2026-12-01 |
| Related | [SPEC](./SPEC.md) · [PLAN](../PLAN.md) · [Learning log](./learning-log.md) |

---

## 1. Purpose and objectives

### 1.1 Product objective
Give non-technical page authors a browser-based visual editor for building simple single-page websites. They compose pages from predefined components, style them through a properties panel, preview them at common device widths, and export a standalone, secure HTML file. A built-in inspector points out accessibility, SEO and design problems before export.

### 1.2 Engineering objective
The project is also a showcase of **professional AI-assisted software engineering**:
- requirements and architecture decided before any code is written
- recorded architectural decisions (ADRs in the [learning log](./learning-log.md))
- non-trivial state management (a normalized document model, and undo/redo with coalescing)
- automated unit, component and end-to-end testing with enforced coverage
- measurable non-functional targets that are verified with evidence, never assumed

### 1.3 Target users
| Persona | Need |
|---|---|
| **Page author** (primary) | Builds a landing or info page quickly without writing code. Expects undo, autosave and a forgiving editor. |
| **Reviewer / evaluator** | Assesses engineering quality: architecture, tests, documentation, AI workflow. |
| **Future contributor (human or AI agent)** | Extends the component set or inspector rules safely, guided by [AGENTS.md](../AGENTS.md). |

### 1.4 Success metrics
| Metric | Target |
|---|---|
| Core user journey (create → style → reorder → undo → preview → export) | Completable end-to-end by keyboard and mouse, proven by E2E tests |
| Every NFR in §4 | Verified with recorded evidence by the end of P10/P11 |
| Adding a new leaf component | Requires only a core definition, a renderer and an icon entry (NFR-10) |

### 1.5 Constraints
- No authentication, no database, no backend persistence in the MVP.
- No paid LLM API, or any network service, in the core functionality.
- Minimal dependencies. The approved list is in [AGENTS.md §3](../AGENTS.md#3-stack-and-approved-dependencies); anything else requires human approval.
- Stack: Next.js (App Router), TypeScript, Ant Design, Zustand, dnd-kit, Zod, Vitest, Playwright.

---

## 2. Scope

### 2.1 In scope (MVP)
- Component library: **Heading, Text, Image, Button, Section**.
- Fixed hierarchy: **Sections only at the root; leaf components only inside Sections; no nested Sections.**
- Visual editing: add, select, edit, delete, duplicate, reorder, and move leaves between Sections.
- Properties panel: content, typography, color, spacing, alignment and Section layout.
- Page settings: title, meta description, language.
- **Undo/redo**, with typing coalescing, a history limit and keyboard shortcuts.
- Responsive preview at desktop, tablet and mobile widths (preview only), plus a chrome-free preview mode.
- Autosave to localStorage, validated restore with recovery, and JSON file import/export.
- Secure, standalone HTML export.
- Rule-based accessibility/SEO/design inspector, with an **interface-only** extension point for a future LLM provider.
- Unit, component and E2E tests on Chromium, Firefox and WebKit.
- Production deployment and a demonstration (P11).

### 2.2 Out of scope (MVP)
| Feature | Reason / future path |
|---|---|
| Per-breakpoint property overrides | Preview-only for MVP; see SPEC §10.4 for the migration path |
| Nested Sections, columns or grids | Hierarchy fixed for MVP; the data model allows it later |
| Image upload / asset storage | localStorage quota; URL-only images |
| Multiple pages, projects or templates | Single document for MVP |
| Live LLM integration | Interface only; future secure server-side design in SPEC §12.4 |
| Authentication, database, collaboration | Constraint §1.5 |
| Inline (on-canvas) rich-text editing | Text is edited in the properties panel; avoids contentEditable pitfalls |
| Custom fonts and web-font loading | Predefined system font stacks only |
| Undo across page reloads | History is in memory; the document itself persists |

---

## 3. Functional requirements

IDs are stable. SPEC sections and PLAN phases refer to them.

### 3.1 Component library
| ID | Requirement |
|---|---|
| **FR-1** | The library offers five component types: Heading, Text, Image, Button and Section. Each is created with sensible defaults. |
| **FR-2** | A component can be added by clicking its library item or by dragging it onto the canvas. Click placement rules are in SPEC §8.5. |

### 3.2 Canvas editing
| ID | Requirement |
|---|---|
| **FR-3** | Clicking a node selects it, and so does focusing it and pressing Enter/Space. Exactly zero or one node is selected and has a visible selection indicator. Clicking empty canvas or pressing Esc deselects. |
| **FR-4** | The selected node can be deleted (toolbar or shortcut). Deleting a Section deletes its children. |
| **FR-5** | The selected node can be duplicated. The copy, including a Section's children, is inserted directly after the original and gets new IDs. |
| **FR-6** | Sections can be reordered at the root. Leaves can be reordered within a Section and moved to another Section. Each is possible by pointer drag, keyboard drag and move-up/down buttons. |
| **FR-7** | The editor enforces the hierarchy: Sections only at the root, leaves only inside Sections, no nested Sections. Invalid drops are rejected with visual feedback. |

### 3.3 Properties
| ID | Requirement |
|---|---|
| **FR-8** | Content properties per type: **Heading** has text and level (h1–h6). **Text** has multi-line text. **Image** has source URL, alt text, a "decorative" flag and width. **Button** has label, link URL and "open in new tab". **Section** has layout direction (column or row), gap, and item alignment and justification. |
| **FR-9** | Style properties: **typography** (font family from predefined stacks, size, weight, line height), **color** (text and background), **spacing** (padding and margin on four sides) and **alignment** (text alignment). Applicability per type is defined in SPEC §4.3. |
| **FR-10** | Page settings: title, meta description, language (BCP 47 tag, default `en`). |

### 3.4 History
| ID | Requirement |
|---|---|
| **FR-11** | Undo and redo user document edits from toolbar buttons (disabled when unavailable) and keyboard shortcuts. Continuous edits such as typing are coalesced into one step. History holds at most 100 steps. Which actions enter history is defined exactly in SPEC §6.2. |
| **FR-12** | Keyboard shortcuts for undo, redo, delete, duplicate and deselect, which do not interfere with native text editing (SPEC §7). |

### 3.5 Preview
| ID | Requirement |
|---|---|
| **FR-13** | Switch the canvas width between desktop (1280px), tablet (768px) and mobile (375px). |
| **FR-14** | Preview mode renders the page without editor chrome (selection indicators, handles, panels) and exits back to editing. |

### 3.6 Persistence and JSON
| ID | Requirement |
|---|---|
| **FR-15** | The document autosaves to localStorage after edits, with a visible status (saved, saving, unsaved, error, autosave disabled). |
| **FR-16** | On startup the saved document is restored only if it passes the full validation pipeline (SPEC §9.3). Invalid, corrupt or unsupported data never crashes the app and is never silently destroyed. |
| **FR-17** | The document can be exported as a versioned JSON file. |
| **FR-18** | A JSON file can be imported through the same validation pipeline, after a confirmation dialog. |
| **FR-19** | The document can be reset to a new blank document after a confirmation dialog. |

### 3.7 HTML export
| ID | Requirement |
|---|---|
| **FR-20** | The page can be exported as a single standalone HTML file (embedded CSS, no scripts, no external dependencies). It visually matches the canvas and is safe against injection (SPEC §11). |

### 3.8 Inspector
| ID | Requirement |
|---|---|
| **FR-21** | The inspector lists accessibility, SEO, design and security issues with severity and a short explanation. It re-runs automatically after edits and on demand. |
| **FR-22** | Activating an issue tied to a node selects that node and scrolls it into view. |
| **FR-23** | Analysis runs through a provider interface. The MVP ships only the rule-based provider. A future LLM provider must run server-side, and API keys are never exposed to or stored in the browser (SPEC §12.4). |

---

## 4. Non-functional requirements

These are the **single source of truth** for measurable targets. A target counts as met only once evidence (command output, numbers, report) is recorded in [PLAN.md](../PLAN.md). Until then its status is "not yet verified".

| ID | Area | Target | Verification method |
|---|---|---|---|
| **NFR-1** | Performance | Property-edit latency (input event → next paint) p95 < 50 ms on a 200-node document, production build | Playwright harness, 30+ samples (P10: 50 measured after 5 warm-ups). Revised in P10 (P10-D1, approved 2026-12-10): the asserted value is a next-paint approximation (event `timeStamp` → first animation frame with the DOM change → a MessageChannel task), which does not prove presentation; Event Timing `duration` (includes presentation; Chromium and Firefox) is reported alongside, and the target counts as met only when both are below it where Event Timing is supported (rule approved by the human, 2026-12-11). Unsupported measurements are reported as unsupported, never as passed. The target itself is unchanged. |
| **NFR-2** | Performance | Undo/redo latency p95 < 50 ms with 200 nodes and a full 100-entry history, production build | Same harness and the same rule |
| **NFR-3** | Performance | Editor initial load LCP < 2.5 s, production build served locally | Playwright + `PerformanceObserver` (`largest-contentful-paint`) |
| **NFR-4** | Accessibility | 0 serious or critical axe violations in the editor (edit and preview mode) and in exported HTML | `@axe-core/playwright` |
| **NFR-5** | Accessibility | The full journey (add → edit → reorder → undo → export) can be completed by keyboard only | Dedicated keyboard-only E2E test |
| **NFR-6** | Compatibility | The full E2E suite passes on Chromium, Firefox and WebKit (current Playwright versions). Edge is covered by Chromium. | Playwright projects |
| **NFR-7** | Quality | Coverage: `src/core/**` ≥ 90% lines and ≥ 85% branches; overall ≥ 75% lines | Vitest v8 coverage thresholds (the run fails below them) |
| **NFR-8** | Security | 100% of the export attack-payload corpus is neutralized | Vitest security suite (SPEC §11.6) |
| **NFR-9** | Reliability | Corrupt, invalid, future-version or unavailable storage never crashes the app and never overwrites the original data | Unit tests of each pipeline failure path, plus E2E with seeded bad storage |
| **NFR-10** | Maintainability | `src/core/**` imports no React, Next, AntD or DOM APIs. Adding a leaf component touches only its core definition, its renderer and its icon entry. | ESLint `no-restricted-imports` boundary rule; exhaustive `Record<ComponentType, …>` typing |
| **NFR-11** | Privacy/Security | No network requests in core flows. No secrets in client code or browser storage. | E2E asserts no outgoing requests during the core journey; code review checklist |
| **NFR-12** | Code quality | 0 TypeScript errors (strict), 0 ESLint errors, Prettier-clean | `npm run typecheck`, `npm run lint`, `npm run format:check` |

---

## 5. User stories and acceptance criteria

Each story lists the requirements it covers. Acceptance criteria become E2E or component tests.

### US-1 Add components (FR-1, FR-2, FR-7)
*As a page author, I want to add components from a library so that I can build a page quickly.*
- **Given** an empty document, **when** I click "Heading", **then** a new Section is created containing a Heading with default text, and the Heading is selected.
- **Given** a selected Section, **when** I click "Text", **then** a Text is appended to that Section and selected.
- **Given** a selected leaf, **when** I click "Button", **then** the Button is inserted after the selected leaf in the same Section.
- **Given** any document, **when** I click "Section", **then** a new Section is inserted after the selected (or containing) Section, or appended at the root.
- **Given** I drag a library item onto a Section, **when** I drop it, **then** it is inserted at the drop position.
- **Given** I drag a leaf library item to the root gap between Sections, **then** the drop is rejected and the document is unchanged.

### US-2 Select and edit properties (FR-3, FR-8, FR-9)
*As a page author, I want to select a component and edit its properties so that it looks the way I want.*
- **Given** a Heading, **when** I click it, **then** it shows a selection indicator and the properties panel shows its content, typography, color, spacing and alignment fields.
- **Given** a selected Heading, **when** I change its level to h2 and its color to `#1a1a1a`, **then** the canvas updates immediately.
- **Given** I enter an invalid value (e.g. color `red;}`), **then** the field shows a validation error and the document is not changed.
- **Given** nothing is selected, **then** the properties panel shows page settings or an empty-state hint.

### US-3 Delete and duplicate (FR-4, FR-5)
*As a page author, I want to delete and duplicate components so that I can restructure quickly.*
- **Given** a selected leaf, **when** I press Delete (focus not in a text field), **then** it is removed and selection moves to the next sibling, or the previous one, or the parent Section, in that order.
- **Given** a selected Section with 3 children, **when** I duplicate it, **then** a Section with 3 copied children (new IDs) appears directly after it and is selected.

### US-4 Reorder and move (FR-6, FR-7)
*As a page author, I want to reorder components and move them between sections so that I can arrange content.*
- **Given** two Sections, **when** I drag the second above the first, **then** their order is swapped.
- **Given** a leaf in Section A, **when** I drag it into Section B (including an empty one), **then** it is removed from A and inserted in B at the drop index.
- **Given** a focused drag handle, **when** I press Space, arrow keys and then Space, **then** the node moves, and a screen-reader announcement describes the move.
- **Given** a selected leaf at the end of a Section, **when** I click "Move down", **then** it moves to the start of the next Section. In the last Section, the button is disabled.
- **Given** I try to drop a Section into a Section, **then** the drop is rejected.

### US-5 Undo and redo (FR-11, FR-12)
*As a page author, I want to undo and redo my changes so that I can experiment without fear.*
- **Given** I type "Hello world" into a Heading's text field in one continuous burst, **when** I undo once, **then** the whole typed text is reverted (coalesced).
- **Given** I delete a node, **when** I undo, **then** the node is restored at its original position. **When** I then redo, **then** it is deleted again.
- **Given** I undo and then make a new edit, **then** redo is no longer available.
- **Given** 101 recorded edits, **then** only the most recent 100 can be undone.
- **Given** focus is inside a text input, **when** I press Cmd/Ctrl+Z, **then** native text undo happens and document history is untouched.
- **Given** I change breakpoint, selection or preview mode, **then** no history entry is created.

### US-6 Page settings (FR-10)
*As a page author, I want to set the page title, description and language so that my page is discoverable and accessible.*
- **Given** page settings, **when** I set the title and description, **then** they appear in the exported HTML `<title>` and `<meta name="description">`.
- **Given** I enter an invalid language tag, **then** the field shows a validation error and the value is not applied.

### US-7 Responsive preview (FR-13, FR-14)
*As a page author, I want to preview my page at different device widths so that I can check how it adapts.*
- **Given** the editor, **when** I select "Mobile", **then** the canvas frame is 375px wide and row Sections wrap their items.
- **Given** preview mode, **then** no selection indicators, drag handles or editing panels are visible. **When** I exit, I return to the same breakpoint and selection.

### US-8 Autosave and restore (FR-15, FR-16)
*As a page author, I want my work saved automatically so that I don't lose it on reload.*
- **Given** I make an edit, **when** about 1 second passes, **then** the status shows "Saved". **When** I reload, **then** the same document is restored with an empty history.
- **Given** localStorage contains corrupt JSON, **when** the app loads, **then** it starts with a blank document, shows a recoverable error, and the original data is kept (backup created, or the original key left untouched).
- **Given** localStorage contains a document with a newer `schemaVersion`, **then** the app shows an "unsupported version" notice, disables autosave and does not modify the stored data.
- **Given** another tab changes the saved document, **then** this tab shows a warning and pauses autosave until I choose to load the newer version or keep mine.

### US-9 JSON import/export (FR-17, FR-18, FR-19)
*As a page author, I want to export and import my page as a file so that I can back it up or move it between browsers.*
- **Given** a document, **when** I export JSON, **then** a `.json` file containing `{ schemaVersion, document }` is downloaded.
- **Given** a valid JSON file, **when** I import it and confirm, **then** the document is replaced and history is cleared.
- **Given** an invalid file (bad JSON, wrong schema, broken invariants, newer version, larger than 2 MB), **then** a specific error is shown and the current document is unchanged.
- **Given** I reset and confirm, **then** a blank document replaces the current one and history is cleared.

### US-10 HTML export (FR-20)
*As a page author, I want to export a standalone HTML file so that I can host my page anywhere.*
- **Given** a document, **when** I export HTML, **then** a single `.html` file with embedded CSS, no `<script>`, the correct `<html lang>`, `<title>` and meta description is downloaded.
- **Given** text containing `<script>alert(1)</script>`, **then** the export contains it as escaped text only.
- **Given** a Button link `javascript:alert(1)`, **then** the export contains no such URL and the inspector reports an unsafe URL.

### US-11 Inspect the page (FR-21, FR-22)
*As a page author, I want automatic feedback on accessibility, SEO and design so that my page is high quality.*
- **Given** an Image with empty alt that is not marked decorative, **then** the inspector lists an "Image missing alt text" error.
- **Given** text with insufficient contrast against its effective background, **then** a contrast error appears showing the measured ratio.
- **Given** an issue tied to a node, **when** I activate it, **then** that node is selected and scrolled into view.
- **Given** I fix the problem, **then** the issue disappears after the automatic re-run.

### US-12 Future AI provider (FR-23)
*As a future contributor, I want a provider interface so that I can add an LLM-based inspector without changing the UI or exposing secrets.*
- **Given** the codebase, **then** `InspectorProvider` is a documented interface with one implementation, `RuleBasedProvider`.
- **Given** any build, **then** no API key input, storage or client-side environment variable exists.

---

## 6. Assumptions and open items
- Content is in one language per page; right-to-left layout is not specially handled in the MVP.
- Page background is white (`#ffffff`) for both rendering and contrast calculation.
- Image URLs are assumed reachable. Broken images show the browser's default broken-image state plus a canvas placeholder.
- Open items are tracked in [PLAN.md](../PLAN.md) under "Open questions".
