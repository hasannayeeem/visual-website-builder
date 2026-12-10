# Technical Specification — AI-Assisted Website Builder & Inspector

| Field | Value |
|---|---|
| Status | Draft for review (Phase 0) |
| Last updated | 2026-12-01 |
| Requirements | [PRD](./PRD.md) (FR-x / NFR-x / US-x IDs) |
| Roadmap | [PLAN](../PLAN.md) |
| Decisions | ADRs in [learning-log](./learning-log.md#3-architecture-decision-records) |

The schemas and signatures below are normative in shape. Exact names may be refined during implementation, but any change in behavior requires a SPEC update and human approval ([AGENTS.md §8](../AGENTS.md#8-human-approval-checkpoints)).

---

## 1. Overview

The application is a **client-side** single-page editor served by Next.js (App Router). There is no backend in the MVP. Everything is built around one serializable **PageDocument**:

```
user input ──► store action ──► pure core operation ──► new PageDocument
                    │                                         │
                    ▼                                         ▼
           history (undo/redo)              React renderers / HTML serializer /
                                            inspector / autosave
```

Covers: all FRs. The architecture is shaped mainly by NFR-10 (maintainability) and NFR-9 (reliability).

---

## 2. Architecture and layering (NFR-10, ADR-003)

### 2.1 Folder layout
```
src/
  app/                       Next.js routes and providers (layout.tsx, page.tsx)
  core/                      PURE TypeScript: no React / Next / AntD / DOM / zustand
    model/                   Zod schemas, inferred types, ids, factories,
                             invariants, operations, placement rules
    components/<type>/       definition.ts per type: props schema, defaults,
                             property-field metadata, style mapping, toHtml (planned, P8)
    registry.ts              Record<ComponentType, ComponentDefinition>
    style/                   cssValues.ts (validators), propsToStyle.ts
    history/                 pure history reducer (record / undo / redo)
    persistence/             envelope, pipeline, migrations/ (none yet: schema v1), errors,
                             StorageAdapter interface + MemoryStorageAdapter
    export/                  url.ts, baseStylesheet.ts (implemented);
                             escape.ts, serializeHtml.ts (planned, P8)
    inspector/               types (Issue, Rule, InspectorProvider), rules/, contrast.ts,
                             rendering.ts, ruleBasedProvider.ts (P9)
  state/                     zustand/vanilla store + slices (may import core, zustand)
  platform/                  Browser adapters: LocalStorageAdapter, file download,
                             file reading, storage-event subscription
  features/
    editor/                  AntD UI: EditorLayout, LibraryPanel, Canvas,
                             PropertiesPanel, PageSettings, Toolbar, StatusBar
      renderers/             React renderer per type: Record<ComponentType, Renderer>
      library/icons.ts       Record<ComponentType, AntD icon>
      fields/                Property-field-kind → AntD control mapping
      dnd/                   dnd-kit wiring (sensors, collision, overlay)
      shortcuts/             Keyboard shortcut hook
    inspector/               InspectorPanel (P9)
    persistence/             Autosave hook, recovery banner, import/export UI
tests/
  e2e/                       Playwright specs, fixtures, perf and a11y harnesses
```
Unit and component tests sit next to their source as `*.test.ts(x)`.

**Implementation status (through P10).** Entries marked "planned" don't exist yet. The inspector's runner is `state/inspectorController.ts` (P9-D3), next to `persistenceController.ts`. Three paths were placed differently during implementation, with the same responsibilities and dependency rules: drag and drop lives in `features/dnd/` (not `features/editor/dnd/`), property-field controls live in `features/editor/properties/` (not `fields/`), and the preview controls (P7) live in `features/editor/preview/`. The perf and a11y harnesses exist since P10 (`tests/e2e/perf.spec.ts`, `tests/e2e/a11y.spec.ts`). The seeded 200-node perf fixture is the one exception to "fixtures in `tests/e2e/`": it lives in `src/core/__fixtures__/perfDocument.ts` (approved P10 deviation), so a unit test can run it through the real load pipeline within the existing Vitest globs.

### 2.2 Dependency rules
| Layer | May import | Must not import |
|---|---|---|
| `core/` | `zod`, other `core/` modules | react, next, antd, @dnd-kit, zustand, `window`/`document`/`localStorage` |
| `state/` | `core/`, `zustand/vanilla` | react, antd, next, `platform/` |
| `platform/` | `core/` (types and interfaces), browser APIs | react, antd, `features/` |
| `features/` | `core/`, `state/`, `platform/`, react, antd, @dnd-kit, `zustand` (React bindings) | — |
| `app/` | `features/`, `state/`, antd registry | `core/` internals directly (go through features) |

Enforcement: ESLint `no-restricted-imports` with file-pattern overrides per layer. P1 must show that a deliberate violation fails lint.

The approved dependency list is maintained in one place only: [AGENTS.md §3](../AGENTS.md#3-stack-and-approved-dependencies).

### 2.3 Rendering model
- The editor root is a client component (`'use client'`). Storage is read **after mount** (in an effect), never during render, which prevents hydration mismatches.
- AntD is wired through `@ant-design/nextjs-registry` (`AntdRegistry` in `app/layout.tsx`) to avoid a flash of unstyled content.

---

## 3. Data model (FR-1, FR-7, FR-8, FR-9, FR-10)

### 3.1 Schema (schemaVersion 1)
All types are inferred from Zod schemas (`z.infer`). Zod is the single source of truth (ADR-006).

```ts
type NodeId = string;                       // crypto.randomUUID() via injectable IdGenerator

type Length = { value: number; unit: 'px' | 'rem' | '%' };   // ranges per field, §4.3
type Color  = string;                       // /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i
type Spacing = { top: Length; right: Length; bottom: Length; left: Length };

type FontFamily = 'system' | 'serif' | 'mono' | 'humanist' | 'geometric'; // mapped to fixed stacks
type FontWeight = 400 | 500 | 600 | 700;
type TextAlign  = 'left' | 'center' | 'right' | 'justify';

type TextStyle = {
  fontFamily?: FontFamily; fontSize?: Length; fontWeight?: FontWeight;
  lineHeight?: number /* 1.0–3.0 unitless */; textAlign?: TextAlign;
  color?: Color; backgroundColor?: Color;
  padding: Spacing; margin: Spacing;
};
type BoxStyle = { backgroundColor?: Color; padding: Spacing; margin: Spacing };

type HeadingNode = { id; type: 'heading'; props: { text: string; level: 1|2|3|4|5|6; style: TextStyle } };
type TextNode    = { id; type: 'text';    props: { text: string; style: TextStyle } };
type ImageNode   = { id; type: 'image';   props: { src: string; alt: string; decorative: boolean;
                                                   width: Length; style: BoxStyle } };
type ButtonNode  = { id; type: 'button';  props: { label: string; href: string; openInNewTab: boolean;
                                                   style: TextStyle } };
type SectionNode = { id; type: 'section'; children: NodeId[];
                     props: { direction: 'column' | 'row'; gap: Length;
                              alignItems: 'start'|'center'|'end'|'stretch';
                              justifyContent: 'start'|'center'|'end'|'space-between';
                              style: BoxStyle } };

type LeafNode = HeadingNode | TextNode | ImageNode | ButtonNode;
type Node = LeafNode | SectionNode;           // discriminated union on `type`

type PageSettings = { title: string /* ≤ 200 */; description: string /* ≤ 500 */;
                      lang: string /* BCP 47 regex, default 'en' */ };

type PageDocument = { page: PageSettings; rootIds: NodeId[]; nodes: Record<NodeId, Node> };

type PersistedEnvelope = { schemaVersion: 1; savedAt: string /* ISO */; document: PageDocument };
```

**Node IDs (approved I-1, 2026-12-02):**
- A `NodeId` must match `^[A-Za-z0-9_-]{1,128}$`: 1–128 characters from ASCII letters, digits, `_` and `-`. UUIDs from `crypto.randomUUID()` qualify.
- `__proto__`, `constructor` and `prototype` are rejected, even though they match the pattern.
- Lookups use own-property checks only (`Object.hasOwn`), so an ID can never resolve to an inherited `Object.prototype` member.
- **Implications for P4 JSON import:**
  - Imported documents whose node IDs (record keys, `id` fields, `rootIds` or `children`) break this rule are rejected at pipeline step 5 (`SchemaError`) with the offending path. IDs are **not** rewritten or repaired automatically.
  - A key that passes the schema but differs from its node's `id` is caught at step 6 (invariant I5).
  - P4 error messages must name the invalid ID. Tests must include reserved-name and invalid-character IDs in imported files.

**Why lengths are structured objects:** values like `{value, unit}` are validated per part and then rendered as CSS. No free-form CSS string ever reaches the output (§11.3).

**Text limits:** Heading and Button text max 500 characters; Text max 10,000; URLs max 2,048; alt max 500.

### 3.2 Normalization (ADR-001)
Nodes are stored flat in `nodes`; order comes from `rootIds` and `SectionNode.children`. Lookup, move and delete are O(1) by ID, and unchanged nodes keep their object identity across edits (structural sharing). That keeps history snapshots cheap (§6) and lets React skip re-rendering unchanged nodes.

### 3.3 Invariants
`checkInvariants(doc): InvariantViolation[]` is pure and runs at load/import time (§9.3) and in tests after every operation. In development builds it also runs after every store edit (an assertion).

| ID | Invariant |
|---|---|
| I1 | Every ID in `rootIds` exists in `nodes` and is a `section`. |
| I2 | Every ID in any `children` exists in `nodes` and is a leaf (not a `section`). |
| I3 | Every node is referenced exactly once (in `rootIds` or exactly one `children`), so there are no orphans and no shared nodes. |
| I4 | No duplicate IDs within `rootIds` or within any `children`. |
| I5 | Each record key equals its node's `id`. |
| I6 | Only `section` nodes have `children`, which follows from the schema. |

### 3.4 Operations (pure)
`core/model/operations.ts`. Each operation is `(doc, args) → Result<PageDocument, OperationError>`, except the creating operations: `addNode` and `duplicateNode` return `Result<{ document: PageDocument; nodeId: NodeId }, OperationError>`, so the caller can select the created node (US-1, US-3). Operations never mutate their input, and they return the **same reference** when nothing changed, so a no-op edit records no history.

| Operation | Notes |
|---|---|
| `addNode(doc, type, placement, ids)` | Uses the factory defaults. A leaf placed at the root (`parentId: null`) is valid **only when the document has no Sections**. The operation then atomically creates a Section at the root and the leaf inside it, and `nodeId` is the **leaf's** ID. If Sections exist, a root leaf placement is `INVALID_PLACEMENT`. |
| `removeNode(doc, id)` | Removing a Section removes its children. |
| `duplicateNode(doc, id, ids)` | Deep-copies a Section's children with new IDs and inserts after the original. `nodeId` is the copy's ID (the copied Section for a Section). |
| `moveNode(doc, id, placement)` | Validated with `canPlace`. Moves to the same position are no-ops. |
| `updateNodeProps(doc, id, patch)` | Validated against the type's props schema; an invalid patch gives an error and leaves `doc` unchanged. |
| `updatePageSettings(doc, patch)` | Validated against `PageSettingsSchema`. |

`Placement = { parentId: NodeId | null; index: number }` (`null` = root). For moves, `index` refers to the target list **after** the node has been removed from its current position.

**Patch semantics** (`updateNodeProps`, `updatePageSettings`; approved I-2):
- Plain objects, including null-prototype objects, are merged recursively. Other values replace. An explicit `undefined` deletes an optional key.
- The merged result is validated with the strict schema.
- The keys `__proto__`, `constructor` and `prototype` are rejected **at every depth** of the patch, giving `INVALID_PROPS` / `INVALID_PAGE_SETTINGS` with a `Forbidden key` issue at the full path. The document is unchanged.

**ID generator contract** (approved I-4):
- A generator that returns an existing, repeated, malformed or reserved ID is a broken internal contract, so the operation **throws**. Every such check runs before any document is returned, so no partial result can escape and the input is never mutated (operations are pure).
- All user-facing validation failures (placement, props, page settings, not found) return `Result` errors and never throw.
- How the store handles these exceptions is a P3 integration concern (PLAN P3).

`canPlace(doc, nodeType, placement): boolean` is the single hierarchy rule shared by operations, DnD (§8) and the move buttons. Sections may only be placed at the root; leaves only in a Section.

---

## 4. Component registry and rendering (FR-1, FR-8, FR-9, NFR-10)

### 4.1 Core definition (pure)
```ts
interface ComponentDefinition<T extends ComponentType> {
  type: T;
  label: string;                         // display name (plain text)
  isContainer: boolean;                  // true only for 'section'
  propsSchema: z.ZodType<PropsOf<T>>;
  createDefaultProps(): PropsOf<T>;
  fields: PropertyField[];               // metadata that drives the properties panel
  toStyle(props: PropsOf<T>): CssDeclarations;  // via shared propsToStyle (§4.4)
  toHtml(node: NodeOf<T>, ctx: SerializeContext): string;   // added to the interface in P8 (§11)
}
export const registry: { [K in ComponentType]: ComponentDefinition<K> };
```
`SerializeContext` (approved P8-D1) is `{ className: string; childrenHtml: string }`. `serializeHtml` assigns the generated class name and serializes a Section's children first, so a definition never sees the class counter or the stylesheet.

**Phasing (approved 2026-12-02):** `toHtml` is not part of the interface before P8. It is added together with its implementation and security tests, rather than as a stub or optional member.

`PropertyField` is pure metadata, for example:
`{ key: 'style.fontSize', group: 'typography', kind: 'length', label: 'Font size', spec: 'fontSize', optional: true }`.
- Length and spacing fields refer to a **named length spec** (approved I-3). Allowed units and ranges come from the single `LENGTH_SPECS` table in `core/style/cssValues.ts`, which also drives the Zod schemas and the CSS serializers.
- Registry consistency tests check that every field's metadata agrees with its schema (`core/registry.test.ts`). Those tests must be kept.
Field kinds: `text`, `textarea`, `select`, `number`, `length`, `color`, `spacing`, `boolean`, `url`.

### 4.2 UI side (React)
- `features/editor/renderers/index.ts`: `const renderers: { [K in ComponentType]: Renderer<K> }`. A missing renderer is a compile error.
- `features/editor/library/icons.ts`: `Record<ComponentType, ReactNode>`.
- `features/editor/fields/`: maps each `PropertyField.kind` to an AntD control. The panel is generated from `registry[type].fields`. Controls validate locally and dispatch `updateNodeProps`. An invalid value shows an inline error and is not dispatched.
- Renderers are memoized on node identity (`React.memo`) and read their node from the store by ID through a selector.

### 4.3 Property applicability
| Group | Heading | Text | Image | Button | Section |
|---|---|---|---|---|---|
| Content | text, level | text | src, alt, decorative, width (px 16–2000 / % 1–100) | label, href, openInNewTab | direction, gap (px 0–200), alignItems, justifyContent |
| Typography | family, size (px 8–160 / rem 0.5–10), weight, line height | ✓ | — | ✓ | — |
| Color | text, background | ✓ | background | ✓ | background |
| Spacing | padding/margin (px 0–400 / rem 0–25) | ✓ | ✓ | ✓ | ✓ |
| Alignment | textAlign | ✓ | — | ✓ | via alignItems/justifyContent |

### 4.4 One style mapping for canvas and export
`propsToStyle(props) → CssDeclarations` (`Array<[cssProperty, cssValue]>`) is the **only** place props become CSS. Every value passes through the `cssValues.ts` serializers (§11.3).
- The canvas adapter converts the declarations to a React `CSSProperties` object (camelCase).
- The HTML serializer writes them into a class rule.

Because both use the same output, the canvas and the export cannot drift apart (tested in P8).

### 4.5 Editor chrome
Selection outlines, drag handles and node toolbars wrap renderers in a `NodeFrame` component. Renderers output content markup only, so preview mode (FR-14) just renders without `NodeFrame`.

---

## 5. State management (Zustand)

### 5.1 Store shape
The store is created with `zustand/vanilla` `createStore` in `state/`, and React binds it through `useStore` with selectors.

```ts
type EditorState = {
  history:     { past: PageDocument[]; present: PageDocument; future: PageDocument[];
                 coalesce: { key: string; at: number } | null };
  selection:   { selectedId: NodeId | null };
  ui:          { breakpoint: 'desktop'|'tablet'|'mobile'; mode: 'edit'|'preview';
                 inspectorOpen: boolean };
  persistence: { status: 'idle'|'dirty'|'saving'|'saved'|'error'|'disabled';
                 error: PersistenceError | null; externalChange: boolean;
                 notice: PersistenceNotice | null };   // notice: approved P4-D3
  inspector:   { issues: Issue[]; running: boolean; forDocument: PageDocument | null;
                 failed: boolean };                    // failed: P9 (see below)
};
```
The current document is always `history.present`.

**Inspector slice (P9-D4, approved 2026-12-10).** Actions: `setInspectorRunning(running)`; `applyInspectorResult(issues, forDocument)`, a no-op unless `forDocument === history.present` (the stale guard); and `inspectionFailed()`, which ends the run and keeps the previous issues. `failed` was added during implementation (human requirement, 2026-12-10) so that a failed run, including a failed manual Run on an unchanged document, is never shown as a current result. A successful run clears it. None of these actions touches history, coalescing, selection or any other slice.

**Slice phasing (approved P3-D1):** P3 implements the `history`, `selection` and `ui` slices. The `persistence` slice is added in P4 and the `inspector` slice in P9, each with its own tests showing that its actions never create history entries. No placeholder types or slices are created early.

### 5.2 Actions
- **Document edits** go through one entry point: `applyEdit(operation, options?: { coalesceKey?: string })`. It runs the pure operation, records history (§6), then fixes selection. Every user-initiated document change uses it (enforced by code review and tests). There is no other way to set `present`, apart from the replace actions below.
- **Replace actions:** `loadDocument(doc)` (startup), `importDocument(doc)` and `resetDocument()`. These set `present` and clear history (§6.2).
- **Non-document actions:** `select`, `setBreakpoint`, `setMode`, `toggleInspector`, persistence status setters and `undo`/`redo`.
- **Selection repair** after any document change: if `selectedId` no longer exists, it falls back to next sibling → previous sibling → parent Section → null (PRD US-3).
- **Dependencies** such as `clock.now()` and `ids.next()` are injected when the store is created, so tests are deterministic.
  - **Approved P3-D4:** `createEditorStore` takes `ids`, `clock` and `assertInvariants` as required options. The production implementations (a `crypto.randomUUID` ID generator, a `Date.now` clock, and the dev-only flag derived from `NODE_ENV`) are built in P5, where the store is first created. Neither `core/` nor `state/` reads platform globals.
- **Failure handling in `applyEdit`** (approved P3-D2):
  - A failed `Result` (`ok: false`) is returned to the caller and leaves the **entire** store state unchanged (document, history, coalescing, selection).
  - A no-op (`ok` with the same document reference) also leaves state unchanged, without even a `setState` call.
  - If the operation **throws** (a broken `IdGenerator` contract, SPEC §3.4) or the dev-only invariant assertion fails, the exception is **rethrown** without touching state. In P5 it reaches a UI error boundary.
  - User-facing validation failures are always returned as `Result` errors, never thrown.
- **Selectors** use shallow equality. Components subscribe to the smallest slice they need (e.g. one node by ID). This supports NFR-1.

No `immer`: operations do structural sharing by hand (ADR-002 rationale: fewer dependencies, explicit sharing).

---

## 6. Undo/redo history (FR-11, NFR-2, ADR-002)

### 6.1 Design: snapshot stacks
`core/history/history.ts` is pure and framework-independent:
```ts
record(h, next: PageDocument, opts: { coalesceKey?: string; now: number }): History
undo(h): History        redo(h): History        breakCoalescing(h): History
```
- `record` does nothing if `next === h.present` (no-op edit).
- If `opts.coalesceKey` equals `h.coalesce.key` **and** `now - h.coalesce.at ≤ 500 ms`, then `present` is replaced and `past` is unchanged (merged). `coalesce.at` is updated, which gives a sliding window.
- Otherwise `present` is pushed onto `past` and `future` is cleared.
- `past` is capped at **100** entries; the oldest entries are dropped first.
- `undo` and `redo` move snapshots between the stacks and reset `coalesce` to `null`.
- **Self-cancelling burst (approved P3-D3):** after a coalesced merge, if the new `present` deep-equals the snapshot on top of `past`, the burst changed nothing overall.
  - That top snapshot (the burst's **own** entry) is popped and becomes `present` again, which keeps the original object identity, and `coalesce` is reset to `null`.
  - Every other entry in `past` stays as it was. `future`, already cleared when the burst started, is not restored.
  - Only a coalesced merge can trigger this. An ordinary edit that happens to restore an earlier state stays a normal undo step.

**Why snapshots rather than the command pattern:** with structural sharing (§3.2) each snapshot costs only the changed path, roughly O(depth), not O(document). Snapshots can't produce inverse-operation bugs, they work for every operation automatically, and they are easy to test. The memory cost (100 × changed paths) is acceptable for documents of a few hundred nodes. Command or patch history stays possible if collaboration is ever needed (ADR-002).

### 6.2 History semantics (normative; the single definition)
| Action | History behavior |
|---|---|
| User document edits: add, delete, duplicate, move/reorder, property change, page-settings change | **Recorded** (one entry each) |
| Continuous edits (typing in text fields, number/slider drags, color picker drags) | **Coalesced** by `coalesceKey = "<nodeId|page>:<propPath>"` within a 500 ms sliding window |
| Coalescing break | Field blur, selection change, any structural operation, undo/redo, drag start |
| Drag and drop | **One entry per completed drop.** No document change during drag-over. A cancelled drag records nothing. |
| Selection changes | **Not recorded.** After undo/redo, selection is kept if the node exists; otherwise it is repaired (§5.2). |
| UI state (breakpoint, preview mode, panels, inspector) | **Not recorded** |
| Startup load from storage | Sets the initial `present`; history starts **empty** |
| JSON import | Confirmation dialog → replaces `present`, **clears** history (not undoable) |
| Reset / new document | Confirmation dialog → replaces `present`, **clears** history (not undoable) |
| Self-cancelling coalesced burst (e.g. type a character, then delete it within the window) | The burst's own entry is **removed** and coalescing resets; other entries are kept (§6.1, P3-D3) |
| Failed or no-op edit, or an operation that throws | **No state change at all** (§5.2, P3-D2) |
| Autosave and inspector runs | **No effect** on history |
| Invalid edit (rejected by schema or `canPlace`) | **Not recorded**; document unchanged |
| History limit | 100 undo steps. A new edit clears the redo stack. |

### 6.3 Text field integration
Text inputs are controlled by the store value. Each keystroke dispatches `applyEdit(updateNodeProps…, { coalesceKey })`; on blur the field calls `breakCoalescing`. This keeps the canvas live while one typing burst stays one undo step.

---

## 7. Keyboard shortcuts (FR-12, NFR-5)

| Shortcut | Action | Condition |
|---|---|---|
| Cmd/Ctrl + Z | Undo | Focus not in an editable element |
| Cmd/Ctrl + Shift + Z, Ctrl + Y | Redo | Same |
| Delete, Backspace | Delete selected node | Same, and a node is selected |
| Cmd/Ctrl + D | Duplicate selected node (prevents the browser's bookmark shortcut) | Same |
| Esc | Deselect, or exit preview mode | Always (not while a drag is active) |
| Space/Enter on drag handle, then arrows, Space/Esc | Keyboard drag (dnd-kit) | Handle focused |

An "editable element" is any `input`, `textarea`, `select` or `[contenteditable]`, or an element inside an AntD picker popup. In those, the browser's native behavior wins (US-5). A single `useEditorShortcuts` hook on `window` handles all shortcuts. It ignores events with `isComposing` set (IME input).

**Clarification (approved P5-D5, 2026-12-07):** while a modal, dialog or AntD popup is open, every shortcut, Esc included, is ignored: Esc then only closes that modal or popup. Otherwise Esc deselects "always", as stated above, including from an editable element; focus then moves to the canvas.

**Clarification (approved P6-D4, 2026-12-07):** while a drag is active, **every** editor shortcut is ignored (not only undo/redo), and so is any keydown the drag sensor has already handled (`defaultPrevented`, e.g. Esc cancelling a drag). See §8.4 for the other controls.

**Clarification (approved P7-D5, 2026-12-07):** in preview mode only Esc acts: it exits preview and does **not** deselect (the selection is kept for the return to editing). Every other shortcut is ignored in preview. The modal/popup rule above still takes precedence.

---

## 8. Drag and drop (FR-2, FR-6, FR-7)

### 8.1 Structure (revised by approved P6-D2, P6-D3, P6-D8)
- A single `DndContext` wraps the library and the canvas. dnd-kit provides the sensors, activation, keyboard events, the `DragOverlay` and the draggable a11y attributes; **targeting is our own** (§8.3), so no `SortableContext` or sortable transforms are used.
- **Static layout:** nothing moves while dragging. An insertion indicator (drawn without changing layout) marks the resolved position; the `DragOverlay` chip names the dragged item and shows "Not allowed here" when the drop would be invalid.
- Draggable IDs: canvas nodes use their `NodeId`. Library items use `library:<type>` (node IDs cannot contain `:`).
- Drop zones: each leaf frame, each Section body (`section-body:<sectionId>`, so empty Sections are targets), each Section header strip, and **root gaps** `root-gap:<i>` for `i = 0…n` above, between and below Sections. On an empty page, `root-gap:0` fills the canvas.

### 8.2 Sensors
- `PointerSensor` with `activationConstraint: { distance: 6 }`, so a click still selects without starting a drag.
- `KeyboardSensor` with a custom coordinate getter that steps through `dropSlots` (below) instead of geometry. Space/Enter pick up and drop; Esc and Tab cancel (Tab never drops by accident).
- Drag starts only from the node's drag handle: an always-present button next to the select target (never nested in it), labelled like the select target, e.g. "Drag Heading: Welcome" or "Drag Section 2" (approved P6-D5).
- Library items are **pointer-draggable only**; Enter/Space keep click-to-add. A click that follows a completed or cancelled library drag is ignored.
- **Keyboard drags (approved P6-D7)** don't use geometry. Picking up a node computes `dropSlots(doc, source)`: every valid insertion slot in document order, with the two no-op slots around the node merged into one "current position". ↓/→ move to the next slot and ↑/← to the previous one (row Sections follow the same linear order); the ends clamp. Space or Enter drops, Esc cancels. Empty Sections are always reachable (slot 0).

### 8.3 Validation and targeting (revised by approved P6-D1, P6-D8)
- `resolveDrop(doc, source, slot) → DropPlan | null` is pure and lives in `core/model/drop.ts` (a separate module from `placement.ts` because it dry-runs `operations.ts`, which imports `placement.ts`):
  - `source`: `{ kind: 'node', id }` or `{ kind: 'library', type }`.
  - `slot`: `{ parentId: NodeId | null, index }` — an insertion slot in the **current** list, before removal — or `null` (no target).
  - `DropPlan`: `{ kind: 'move', id, placement, noop }` or `{ kind: 'add', type, placement }`, with `placement` in `moveNode` (after-removal) semantics. A slot directly before or after the node itself gives `noop: true`.
  - Validity comes only from dry-running the real operation (`moveNode`/`addNode`), so `canPlace` and the empty-page rule (D4) are never duplicated. The input document is never mutated.
- **Pointer targeting is hit-testing:** only the innermost drop zone under the pointer counts (the smallest rect that contains it); there is no nearest-target fallback, so an invalid position is never redirected to a valid one. The hit becomes a slot:
  - leaf → its parent at its index or index + 1, by the leaf's midpoint (x-axis in row Sections)
  - Section body → that Section, at the gap nearest the pointer (0 if empty)
  - Section header strip → the root, at that Section's index or index + 1, by midpoint
  - `root-gap:i` → the root at `i`
  - canvas background or outside the canvas → `null`
- **Scale-invariant (P7-D9):** zone rects (`getBoundingClientRect`) and pointer positions (`clientX/Y`) are both screen coordinates that already include the canvas scale, and uniform scaling keeps the "smallest zone" order. The `DragOverlay` chip renders outside the scaled frame (full size), and the 6 px activation distance is measured on screen. Keyboard drags move by slots, not coordinates.
- Whether a slot is allowed is decided only by `resolveDrop`. So a Section over a leaf or a Section body ("Section into Section") and a leaf over a root gap or Section header are rejected. When the result is `null`, the overlay shows "Not allowed here" and dropping does nothing.

### 8.4 Lifecycle
| Phase | Behavior |
|---|---|
| `onDragStart` | `breakCoalescing`; remember the source and the current document; show the `DragOverlay` (pointer drags only; keyboard drags show the insertion indicator) |
| `onDragMove` | On every pointer move (not only when the target ID changes), recompute the slot and update the **visual** indicator only; the document is not changed |
| `onDragEnd` | Recompute the slot from the final pointer position and the latest geometry (or the keyboard slot), then run `resolveDrop` against the current document. If the document changed since drag start, the drop is rejected. If the plan is valid and changes something: one `applyEdit(moveNode or addNode)`, i.e. one history entry. The moved or added node becomes selected, and focus moves to its drag handle (a moved node) or select target (an added node). |
| `onDragCancel` (Esc) | Nothing changes; no history entry |

- **Screen-reader announcements:** dnd-kit's own announcements are silenced (they only know the `over` ID, which our targeting doesn't use). An editor-owned `aria-live="assertive"` region announces pick-up, every prospective position, "cannot be dropped here", the result and cancellation, with 1-based human-readable labels such as "Heading: Welcome moved to Section 2, position 1." dnd-kit's screen-reader instructions are kept on the handles. dnd-kit still renders its own (silent) `role="status"` region, so tests address the status bar through its footer.
- **While a drag is active (approved P6-D4),** every control that changes the document is disabled: Undo, Redo, Duplicate, Delete, New page, Import JSON, node-toolbar and properties-panel move/duplicate/delete buttons, all property fields, library click-to-add, and the persistence banner actions. All editor shortcuts are ignored (§7). Read-only actions (Export JSON, downloads, selection) stay available. The breakpoint selector and the "Preview" button are also disabled during a drag (approved P7-D7), so the layout cannot change under an active drag; drop, cancel and unmount re-enable them. Drag state lives in the feature layer, not the store. A snapshot guard rejects the drop if the document changed anyway. Drop, cancel and unmount always restore normal interaction.

### 8.5 Non-drag alternatives
- **Move up/down buttons** (node toolbar and properties panel) use `canPlace`:
  - A leaf at the edge of its Section crosses into the start or end of the adjacent Section.
  - A Section moves among root positions.
  - The buttons are disabled when no move is possible.
  - These buttons are also the most reliable target for E2E tests.
- **Click-to-add placement (FR-2):**
  - A leaf goes after the selected leaf, or at the end of the selected Section. With no selection it goes at the end of the last Section; with no Sections, a new Section is created around it.
  - A Section goes after the selected (or containing) Section, or at the end of the root.

---

## 9. Persistence and validation (FR-15 – FR-19, NFR-9)

### 9.1 Storage adapter
```ts
interface StorageAdapter {
  read(key: string): Result<string | null, StorageUnavailableError>;
  write(key: string, value: string): Result<void, StorageUnavailableError | QuotaExceededError>;
  remove(key: string): Result<void, StorageUnavailableError>;
  keys(): Result<string[], StorageUnavailableError>;   // approved P4-D2
}
```
**Errors (approved P4-D4):**
- `PersistenceError` is a discriminated union of plain objects (`{ kind: 'parse' | 'tooLarge' | 'envelope' | 'unsupportedVersion' | 'migration' | 'schema' | 'invariant' | 'storageUnavailable' | 'quotaExceeded' | 'notFound' | 'fileRead', message, … }`), returned inside `Result`. These are not `Error` subclasses.
- Messages are plain text. Echoed values are shown as bounded previews (truncated, with control and bidi characters escaped). They are safe to render as text, never as HTML.
- `MemoryStorageAdapter` lives in `core/persistence/` and is used by tests.
- `LocalStorageAdapter` lives in `platform/`. It wraps every call in try/catch, because access can throw in privacy modes, and it classifies quota errors.

**Keys:**
- primary: `aiwb:document`
- backups: `aiwb:document:backup:<ISO timestamp>[-n]`

**Backup rules (approved P4-D2, P4-D6, P4-D7):**
- **Write and verify first:** a backup is written and read back to confirm it before any recovery proceeds. If writing or verifying fails, it counts as "backup failed" and the primary key stays byte-for-byte unchanged.
- **No overwrites:** if the timestamped key already exists, a numeric suffix (`-1`, `-2`, …) is added. An existing key is never overwritten.
- **Reuse identical data:** if an existing backup already holds exactly the same raw text, its key is reused and nothing new is written (P4-D7).
- **App-owned keys only:** only keys starting with `aiwb:document:backup:` count as backups. Other keys are never read for this purpose and never removed.
- **Never deleted automatically (P4-D6):** "3" is a reported threshold. The `recovered` notice includes the backup count, and the user can remove backups explicitly (UI in P5). The retention limit never causes recovery data to be lost.
- **Enumeration failures:** if `keys()` fails, the backup itself can still succeed; only the count is reported as unknown.

### 9.2 Envelope
```ts
const EnvelopeSchema = z.object({ schemaVersion: z.number().int().min(1), savedAt: z.string().optional(),
                                   document: z.unknown() });
```
The version lives in the envelope so it can be read **before** the document shape is known.
- **Envelope strictness (approved M2):** the envelope is **non-strict**, so unknown envelope fields are dropped. The `document` inside it is validated with the **strict** schemas.
- `document` must be present. `savedAt` is always written as an ISO string, but is optional when reading.
- Production `CURRENT_SCHEMA_VERSION` is **1**.

### 9.3 Validation pipeline (shared by startup load and JSON import)
`loadDocumentFromText(raw: string): LoadResult` is pure, in `core/persistence/pipeline.ts`.

| Step | Check | Failure result |
|---|---|---|
| 1 | Parse JSON safely (`try { JSON.parse }`). For imports, size ≤ 2 MB is checked first. | `ParseError` / `TooLargeError` |
| 2 | Validate the envelope (`EnvelopeSchema.safeParse`) | `EnvelopeError` |
| 3 | `schemaVersion > CURRENT_SCHEMA_VERSION` → **reject**. Never migrate down, never rewrite. | `UnsupportedVersionError` |
| 4 | `schemaVersion < CURRENT`: validate `document` against **that version's** schema, then apply step migrations `vN → vN+1` in order, validating after each step against the target version's schema | `MigrationError { fromVersion, step, issues }` |
| 5 | Validate against the current `PageDocumentSchema` | `SchemaError { issues }` |
| 6 | `checkInvariants(document)` must return no violations (§3.3) | `InvariantError { violations }` |
| 7 | Accept → `{ ok: true, document, migratedFrom?: number }` | — |

Only after step 7 does the store replace `present` (and clear history, §6.2).

- **Migrations (approved P4-D1):**
  - The pipeline takes a version configuration: the current version, the current schema, legacy schemas per version, and step migrations `vN → vN+1`.
  - The production configuration is version 1 with no migrations.
  - The mechanism is proven by tests that inject a **hypothetical v2** configuration with a test-only v1 → v2 migration. The envelope still requires `schemaVersion ≥ 1`.
  - A migration that throws becomes a `migration` error, because corrupt data must never crash the app (NFR-9).
- **Size limit (approved M1):** for imports, the limit is **2 MB measured in UTF-8 bytes** (2,097,152). Exactly the limit is accepted, one byte over is rejected. The platform also checks `File.size` before reading. Startup loads from storage have **no** size limit (a known limitation; browsers cap localStorage themselves).
- **Duplicate raw JSON keys (approved M4):** `JSON.parse` keeps the last of duplicate object keys, and this is not detected (a known limitation). Our exporter never writes duplicate keys. Duplicate node IDs in arrays, and every other invariant violation, are still rejected at step 6.
- **Rejected values in messages (approved M5):** error messages name the offending path, and show the offending value (e.g. an invalid node ID) as a bounded preview.
- **Unknown fields:** schemas are `strict` for node props, so typos are not accepted silently. Unknown component types fail at step 5 through the discriminated union.

### 9.4 Startup and recovery
| Situation | Behavior |
|---|---|
| No stored data | Start with a blank document (one empty Section); autosave enabled |
| Storage unavailable | Start blank; status `disabled` with an explanation; JSON export is still possible |
| `UnsupportedVersionError` | **Do not touch storage.** Start blank; autosave `disabled`; a banner explains the problem and offers "Download stored data" (the raw text). Autosave is re-enabled only after an explicit "Discard stored data and start fresh" confirmation. |
| Any other failure (steps 1, 2, 4, 5, 6) | Try to write the raw text to a backup key. **If the backup succeeds:** a banner says "Recovered: your previous data was invalid and was backed up", with a download option, and autosave is enabled. **If the backup fails** (quota or unavailable): the primary key is left unchanged, autosave is `disabled`, and the banner offers "Download stored data" plus an explicit "Reset storage" confirmation. **The original data is never lost without explicit user consent.** |

**Consent for destructive actions (approved P4-D5):**
- Nothing automatic ever overwrites, migrates or removes stored data that could not be loaded. Autosave stays paused while the `unsupportedVersion` or `backupFailed` notice is active.
- Only two explicit, user-confirmed actions may remove the primary key:
  - "Discard stored data and start fresh" (unsupported version)
  - "Reset storage" (backup failed)
- P4 provides these actions; P5 provides the confirmation UI. A failed removal leaves autosave disabled and reports the error.

**Notices (approved P4-D3):** `PersistenceNotice` is one of:
- `storageUnavailable`
- `unsupportedVersion { version, supported }`
- `recovered { backupKey, backupCount | null, error }`
- `backupFailed { error, storageError }`

When notices are set, replaced and cleared:
- They are **set** only by startup.
- `storageUnavailable` lasts for the session.
- `unsupportedVersion` and `backupFailed` are **cleared** only by their consent action succeeding.
- `recovered` is cleared by an explicit dismiss.
- A newer startup outcome **replaces** any existing notice.
- Import failures never set a notice or `error`: they are returned to the caller.
- "Download stored data" reads the raw text again from the primary or backup key, and returns `notFound` or `storageUnavailable` errors instead of throwing.

### 9.5 Autosave
- Subscribes to `history.present` changes and debounces them by **800 ms** (status `dirty` → `saving` → `saved`).
- Writes `PersistedEnvelope` JSON to the primary key.
- If the write fails with a quota error: status `error`, and the document stays in memory. One retry happens on the next edit; it never retries in a loop.
- Paused while `persistence.status === 'disabled'` or `externalChange === true`.
- **No stale saves:**
  - A save always writes the document that is current when it runs, never a captured older one.
  - Loading from storage (startup or "Load newer version") cancels any pending save and marks the result `saved` without writing.
  - Import and reset reschedule a save of the new document.
- **Only document changes save:** persistence-only state updates (status, error, notice, `externalChange`) never trigger a save, and never create history entries.

### 9.6 Multi-tab
- `platform/` subscribes to the `storage` event for the primary key. When another tab writes it, set `externalChange = true` and pause autosave.
- A banner offers "Load newer version" (runs the pipeline, confirms, replaces the document and clears history) or "Keep mine" (resumes autosave, which overwrites the other tab's data, and the user is told so).

### 9.7 JSON file import/export
- **Export:** pretty-printed `PersistedEnvelope`, filename `<slug(title)|page>-<yyyyMMdd-HHmm>.json`, downloaded via Blob in `platform/` (the download helper is built in P5 with its button).
  - **Filename (approved M3):** the timestamp is in **UTC**. The slug keeps only lower-case ASCII letters, digits and single hyphens, is at most 50 characters, and falls back to `page`, so the name is safe on any filesystem.
  - Export followed by import gives a deep-equal document.
- **Import:** `<input type="file" accept="application/json,.json">`, read as text in `platform/`, then the §9.3 pipeline, then a confirmation dialog (it warns that history will be cleared). On success the document is replaced and history cleared; on failure a specific error message is shown and nothing changes.

---

## 10. Responsive preview (FR-13, FR-14)

### 10.1 Breakpoints
| Breakpoint | Frame width |
|---|---|
| Desktop | 1280 px |
| Tablet | 768 px |
| Mobile | 375 px |

### 10.2 Canvas frame
The canvas renders inside a frame of the breakpoint's **logical width**, centred in the work area and **scaled down to fit** when the work area is narrower (approved P7-D9, 2026-12-07; supersedes the earlier "fixed width, horizontal scroll, no transform scaling" rule). The page is always laid out at the logical width; only its drawing is scaled, so wrapping and layout are identical at every scale.

**Auto-fit (approved P7-D9):**
- **Scale:** `scale = min(1, available ÷ logical)`, rounded down to a thousandth (`features/editor/canvas/fit.ts`). "Available" is the work area's content width (inside its padding and scrollbar gutter). The frame is **never upscaled** above 100%, and there is **no minimum** scale. When nothing can be measured, the scale is 1.
- **Rendering:** the frame keeps `width` = 1280/768/375 px and gets `transform: scale(s)` from its top-left corner (`transform: none` at 100%). A transform doesn't change the layout box, so a sizer wrapper takes the scaled size (logical width × s by frame height × s) and is centred. The frame's minimum height is the visible height ÷ s, so it fills the work area at any scale.
- **Recalculated** on every breakpoint or mode change (synchronously, before paint) and by `ResizeObserver` on the work area and the frame: window resizes, panels shown or hidden, content changes. The work area has `scrollbar-gutter: stable`, so a vertical scrollbar appearing can't change the scale and make the layout oscillate.
- **No frame-caused horizontal scrolling.** Vertical scrolling is unchanged. **Genuine content overflow is not hidden:** the frame still doesn't clip, and content beyond it is drawn at the same scale and still produces scrollbars when it exceeds the free space.
- **UI state only:** the scale is never stored, never in history and never autosaved.
- **Both modes:** applies in edit and preview mode (preview hides the panels, so it usually has more room).
- **Footer indicator:** "Canvas N%" (whole percent, rounded down, so 100% always means unscaled), read-only, on the right of the footer and **outside** the save-status live region. Its end margin keeps it clear of the Next.js development indicator.
- **Why a transform is safe here:** the earlier concern ("transforms distort dnd-kit pointer coordinates") applies to dnd-kit's own transform-based sorting, which this editor doesn't use. Targeting compares drop-zone `getBoundingClientRect()`s with pointer client coordinates (§8.3), and both already include the transform. An iframe and CSS `zoom` were rejected: the iframe needs cross-document drag and drop, and `zoom` re-lays out the page at scaled lengths, which can change wrapping.

**Page defaults (approved P8-D2):** the frame sets the page's default text styles explicitly from `PAGE_DEFAULTS` (`core/export/pageDefaults.ts`) instead of inheriting them from the editor's Ant Design environment. The exported page applies the same constant to `body` (§11.2), so the canvas and the export share one source. The values equal what the canvas inherited before P8 (14 px, `line-height: normal`, `#000000e0`, white background), with the font from the `system` stack.

**Details (approved P7-D1, P7-D2):**
- The canvas region itself is the frame: exactly the breakpoint's logical width, **no inner padding** (frame width = page width) and **no clipping** (`overflow: visible`). The work area keeps its padding; it scrolls vertically, and horizontally only for genuine content overflow (P7-D9).
- The breakpoint and mode are UI state in the store (§5): never recorded in history, never autosaved, not persisted. A reload starts on Desktop in edit mode.
- The selector is a radio group labelled "Preview width" (Desktop, Tablet, Mobile), in the editor toolbar and in the preview bar.

### 10.3 Content isolation
- Page content renders under `.aiwb-canvas`, which has a scoped base reset (box-sizing, margins, `img { max-width: 100% }`) and the same base CSS as the export.
- AntD styles are class-scoped (CSS-in-JS) and do not target bare elements inside the canvas.
- The canvas content area is `role="region"` with an accessible label.
- **Shared base stylesheet (approved P7-D3):** `core/export/baseStylesheet.ts` exports `baseStylesheet(scope)`. The canvas uses it with `.aiwb-canvas`; the P8 export must call the same function (never copy its rules). Changing the rules is a SPEC change.
  - **Scope contract:** a single lowercase class selector (`/^\.[a-z][a-z0-9-]*$/`) or the `body` type selector; anything else throws (programmer error).
  - **Rules:** `box-sizing: border-box` on the scope, its descendants and their `::before`/`::after`; `margin: 0` on `h1–h6`, `p`, `figure`; `img { max-width: 100%; height: auto }`; `overflow-wrap: break-word` on `h1–h6` and `p` only (not inherited by editor chrome); one `font-size` rule per heading level from `HEADING_FONT_SIZES_EM` (h1 2em, h2 1.5em, h3 1.17em, h4 1em, h5 0.83em, h6 0.67em).
  - **Heading sizes (P9 scope amendment, approved 2026-12-10):** the values are the current HTML standard's defaults, so Chromium and Firefox render exactly as before. They are stated explicitly because the frozen WebKit build still applies the legacy "h1 inside `<section>` is 1.5em" rule, which rendered every default h1 at 21px instead of 28px in WebKit (found by the P9 computed-style parity test). Being zero-specificity, the rules never override a user's font size or weight. The inspector reads the same table (§12.3).
  - **Zero specificity:** each complete selector is wrapped in one `:where(...)`, so inline component styles and Ant Design classes always win. Only the `::before`/`::after` suffix sits outside, because CSS does not allow pseudo-elements inside `:where()` (specificity 0,0,1, still below any class).
  - The output is deterministic and contains no `<`, `!important` or `@media`. It is rendered as the text of a `<style>` element (no `dangerouslySetInnerHTML`).
  - Verified not to change Ant Design controls inside the canvas (E2E compares their computed styles with the stylesheet enabled and disabled).

### 10.4 Known limitation and migration path
- `@media` queries respond to the browser viewport, not the frame width. The MVP therefore relies only on **intrinsic responsiveness**: percentage widths, `max-width: 100%`, and `flex-wrap: wrap` for row Sections. These behave identically in the frame and in the exported page, so the preview is faithful.
- **Content overflow (approved P7 revision 2):** normal responsive content adapts (row Sections wrap, images are capped at their container, long words in headings and paragraphs break). Arbitrary **oversized user-configured content is not prevented**: e.g. Section padding or gap larger than the frame, large Button padding or a long unbreakable Button label, very large font sizes. Such content overflows the frame **visibly** (the frame does not clip), as it would in the exported page. Values are not clamped; property ranges are unchanged.
- **Auto-fit side effects (P7-D9, accepted):** editor chrome inside the frame (selection outlines, drop indicators, focus rings, drag handles, node toolbars, Section labels) scales with the page. At low scales (e.g. Desktop at ~34% in a 1024 px window with both panels open) these and the text become small. Every node action is also available in the Properties panel and by keyboard. Text may look slightly softer at fractional scales. A separate unscaled overlay for chrome is a possible later improvement, not part of P7.
- If per-breakpoint overrides are added later:
  1. Change the schema so style becomes `{ base, tablet?, mobile? }` (needs `schemaVersion` 2 and a migration).
  2. Either render the preview in an `<iframe srcDoc>` using the HTML serializer output (real media queries), or use CSS container queries on the frame.

### 10.5 Preview mode
- Renders the content without `NodeFrame` and hides the panels.
- The breakpoint selector stays available.
- Esc or the "Exit preview" button returns to edit mode, with selection and scroll position preserved.

**Lifecycle (approved P7-D4 to P7-D6, 2026-12-07):**
- The canvas renders only the renderers: `NodeFrame`, drag handles, node toolbars, select targets and root gaps are unmounted. An empty page previews as an empty frame.
- The header shows a preview bar ("Preview actions": breakpoint selector and "Exit preview") instead of the editor toolbar.
- The library and properties panels stay **mounted but hidden** (`display: none` and `inert`): property drafts and panel scroll survive, and nothing in them can be focused, clicked or dragged. Library items are also disabled as dnd-kit draggables in preview.
- **Read-only:** editing shortcuts are ignored (§7), canvas clicks never change the selection, and no drag can start. The Button renderer never navigates.
- **Exceptions:** the persistence banners and status bar stay visible, and the banner actions stay usable because they protect data and are already confirmation-gated: Load newer version, Keep mine, Discard stored data, Reset storage, Delete backup, and the downloads. A confirmed load replaces the document as usual and the preview shows it.
- **Breakpoint:** a breakpoint chosen inside preview is **kept** on exit; it is never reset to the one used before preview.
- **Scroll:** entering preview saves the work area's horizontal and vertical scroll positions **in page units** (pixels ÷ the current scale) and shows the preview from the top-left. On exit, the canvas first applies the edit-mode scale, then both positions are restored as page units × the current scale, each clamped to its current valid range, so they stay correct even if the scale changed meanwhile (e.g. a window resize during preview). The restore happens once, so later content-size changes (e.g. an image still loading) can shift the position slightly.
- **Focus:** entering focuses "Exit preview"; exiting focuses "Preview". Nothing is focused automatically on load, and StrictMode's repeated effects do nothing extra.

---

## 11. Secure HTML export (FR-20, NFR-8, ADR-007)

### 11.1 Approach
`serializeHtml(doc): string` is a pure string builder in `core/export/`. It calls `registry[type].toHtml` per node.
- **Why not React `renderToStaticMarkup`:** keeping `core/` React-free (NFR-10) and controlling every byte of output make the security guarantees reviewable and testable.
- **Determinism:** the same document always yields byte-identical output, which enables snapshot tests.

### 11.2 Output structure
```html
<!doctype html>
<html lang="{lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>{title}</title>
  <meta name="description" content="{description}">
  <style>/* base reset + one rule per node: .c1{…} .c2{…} */</style>
</head>
<body>
  <main>
    <section class="c1"> <h1 class="c2">…</h1> <p class="c3">…</p> … </section>
  </main>
</body>
</html>
```
| Node | Output |
|---|---|
| Heading | `<h{level}>`; its default size comes from the base stylesheet's heading rules (§10.3) |
| Text | `<p>`; newlines become `<br>` *after* escaping |
| Image | `<img src alt loading="lazy">`; decorative → `alt=""`. No `width` attribute: the width is in the class rule and may be a percentage (approved P8-D4). An unsafe or empty `src` → the image is omitted (the canvas shows a placeholder instead). |
| Button | Its class rule starts with `BUTTON_BASE_CSS` (`display: inline-block; width: fit-content; height: fit-content; text-decoration: none; color: inherit`, shared with the canvas renderer, approved P8-D3; the `fit-content` sizes stop a stretching Section from stretching the Button, so it keeps its canvas size), followed by its own declarations. Valid `href` → `<a href>` styled as a button (with `target="_blank" rel="noopener noreferrer"` when `openInNewTab`). Missing or invalid `href` → `<span>` with the label; no link is emitted. |
| Section | `<section>` |

- Class names are **generated** (`c1`, `c2`, … in traversal order). They never come from user text or node IDs.
- **No `<script>`**, no inline event handlers, no `style=""` attributes. All CSS goes into the single `<style>` block.
- **Stylesheet order:** `baseStylesheet('body')` (§10.3), then a `body` rule from `PAGE_DEFAULTS` (approved P8-D2, the same constant the canvas frame uses), then one rule per node.
- **Format (approved P8-D5):**
  - deterministic and pretty-printed: one element per line, 2-space indentation, LF line endings
  - text content is never re-indented
  - `<title>` and the meta description are always emitted, even when empty
  - an empty page gives an empty `<main></main>`
- **Standalone:** the file needs no application runtime, no external JavaScript and no external stylesheet. Images keep the URL the author entered, so a page with remote images still needs the network to show them. Complete offline display is claimed only for pages without remote images.

### 11.3 CSS: validation per property
`core/style/cssValues.ts` exports one serializer per value kind. Each **re-validates** its input and returns `string | null`. A `null` result drops the declaration, as defense in depth on top of the Zod schemas.

| Kind | Accepted | Output |
|---|---|---|
| Color | `/^#([0-9a-f]{3}\|[0-9a-f]{6}\|[0-9a-f]{8})$/i` | as is, lowercased |
| Length | finite number within the field's range; unit ∈ field's allowed units | `${round(value, 3)}${unit}` |
| Font family | enum key | fixed stack string from a constant table |
| Font weight / text-align / align-items / justify-content / direction | enum | constant mapping |
| Line height | finite number 1.0–3.0 | number |

There is no `url()`, no `expression()`, and no free-form strings in CSS, so CSS injection (including a `</style>` breakout) is impossible by construction.

### 11.4 Escaping by context (`core/export/escape.ts`)
| Context | Function | Escapes |
|---|---|---|
| Text node | `escapeText` | `&` `<` `>` |
| Attribute value (always double-quoted) | `escapeAttr` | `&` `<` `>` `"` `'` |
| URL attribute (`href`, `src`) | `safeUrl` (§11.5), then `escapeAttr` | — |
| `<title>` | `escapeText` (title is RCDATA; still escaped) | |
| `<style>` | Only output of the §11.3 serializers | n/a (no user strings) |
| `<script>` | Never emitted | n/a |

### 11.5 URL policy (`core/export/url.ts`)
`safeUrl(input, kind: 'link' | 'image'): string | null` (implemented in P5 as `core/export/url.ts`, approved P5-D1; the single implementation, used by the canvas, the URL-field warnings and the P8 exporter):
1. Trim; reject if it contains ASCII control characters (U+0000–U+001F, U+007F) or whitespace inside the scheme. Reject if longer than 2,048 characters.
2. If it starts with `#`, `/`, `./`, `../` or `?`, it's a relative URL: allowed for links; images allow path-relative only.
3. Reject protocol-relative `//…`.
4. Otherwise parse with `new URL(input)` and check `protocol` (lowercased) against an allowlist:
   - **links:** `http:`, `https:`, `mailto:`, `tel:`
   - **images:** `http:`, `https:`
5. Everything else returns `null`. This includes `javascript:`, `data:`, `vbscript:`, `file:`, and mixed-case, entity-encoded or whitespace-split variants (the `URL` parser normalizes those, so the check runs on the normalized scheme).

A `null` result means the link becomes a `<span>` and the image is omitted. The inspector rule `security/unsafe-url` reports both (§12.3). The editor's URL fields warn as soon as an unsafe URL is entered. Unsafe URLs are stored (the user may be mid-edit) but are **never rendered as live links on the canvas or in the export**.

### 11.6 Attack-payload test corpus (NFR-8)
`core/export/__fixtures__/payloads.ts` is run against every user-controlled field (text, title, description, alt, label, href, src, lang):
- `<script>alert(1)</script>`, `<img src=x onerror=alert(1)>`, `<svg onload=alert(1)>`
- attribute breakout: `" onmouseover="alert(1)`, `' autofocus onfocus='alert(1)`
- `</title><script>…`, `</style><script>…`
- `javascript:alert(1)`, `JaVaScRiPt:alert(1)`, `  javascript:alert(1)`, `java\tscript:alert(1)`, `&#106;avascript:alert(1)`, `%6Aavascript:alert(1)`
- `data:text/html;base64,…`, `vbscript:…`, `//evil.example`
- CSS values (must be rejected by the schema and the serializer): `red;}</style><script>`, `expression(alert(1))`, `url(javascript:alert(1))`
- Unicode: RTL override U+202E, zero-width characters, full-width `＜script＞`

**Assertions:**
- (a) **String checks:** the output contains no unescaped payload.
- (b) **DOM check:** in jsdom, parse the output; there are no `<script>` elements, no `on*` attributes anywhere, no `href`/`src` whose resolved protocol is outside the allowlist, and exactly one `<style>` element.

Every payload must pass.

---

## 12. Inspector (FR-21, FR-22, FR-23)

### 12.1 Types
```ts
type Issue = { id: string; ruleId: string; category: 'a11y'|'seo'|'design'|'security';
               severity: 'error'|'warning'|'info'; message: string; help?: string;
               nodeId: NodeId | null; source: string /* provider id */ };

interface InspectorProvider {
  readonly id: string;
  analyze(doc: PageDocument, ctx: { signal: AbortSignal }): Promise<Issue[]>;
}

interface Rule { id: string; category: Issue['category']; severity: Issue['severity'];
                 check(doc: PageDocument): Omit<Issue, 'id'|'source'>[] }
```
`RuleBasedProvider` runs every rule synchronously and wraps the result in a Promise to fit the interface. It is the **only** provider in the MVP.

### 12.2 Execution
- Runs 300 ms after the last change to `present`, and on demand with the "Run" button. Only a change of `present` triggers an automatic run; inspector-slice and other non-document updates never do (P9-D3″).
- Each run receives an `AbortSignal`. Results are applied only if `forDocument === present` (stale-result guard).
- **Runs race safely (P9-D3′):** starting a run aborts the previous one, and only the run that is still the latest may apply results, end the running state or report a failure. This holds even for two runs of the same document. A pending (debounced) run counts as running and supersedes the in-flight run: scheduling a run (on any change of `history.present`) aborts the in-flight run immediately, so it can no longer apply results, end the running state or report a failure, even if the document returns to the same reference (edit, then undo) before the pending run starts. A provider rejection or synchronous throw marks the run failed and keeps the previous issues; disposal aborts the in-flight run and ignores anything that settles later.
- The panel groups issues by severity. Activating an issue with a `nodeId` calls `select(nodeId)` and `scrollIntoView` (FR-22).
- **Panel (P9-D1, D7):** the right panel holds "Properties" and "Inspector (n)" tabs; `ui.inspectorOpen` is the active tab, and the landmark is named after it. Node issues are native buttons; focus stays on an activated issue, and moves to the panel's summary if the focused issue disappears in a re-run. Page-level issues are listed but cannot be activated. Messages never contain user content; node labels are rendered as text.

### 12.3 Rules (MVP)
| Rule ID | Category | Severity | Condition |
|---|---|---|---|
| `a11y/image-alt` | a11y | error | Image not decorative and `alt` is empty or whitespace |
| `a11y/heading-order` | a11y | warning | A heading's level is more than one deeper than the previous heading in document order (e.g. h1 → h3) |
| `a11y/color-contrast` | a11y | error | Text contrast against the **effective background** is < 4.5:1, or < 3:1 for large text (≥ 24 px, or ≥ 18.66 px at weight ≥ 700) |
| `a11y/button-label` | a11y | error | Button label is empty or whitespace |
| `seo/title` | seo | error / warning | Title empty (error) or > 60 characters (warning) |
| `seo/description` | seo | warning | Description empty, or > 160 characters |
| `seo/h1-count` | seo | warning | No `h1`, or more than one `h1` |
| `security/unsafe-url` | security | error | `safeUrl` returns `null` for a non-empty `href` or `src` |
| `design/button-no-link` | design | warning | Button has an empty `href` (it exports as non-interactive text) |
| `design/min-font-size` | design | warning | Computed font size < 12 px |
| `design/empty-section` | design | info | Section has no children |
| `design/font-family-count` | design | info | More than 2 distinct font families on the page |

**Effective background:** the node's background, else the parent Section's background, else the page (`#ffffff`). Colors with alpha are alpha-composited over the layer beneath. Contrast follows the WCAG 2.x relative-luminance formula in `core/inspector/contrast.ts`, and is unit-tested against known reference pairs.

Rules use rendering defaults from `createDefaultProps`, `PAGE_DEFAULTS` and the base stylesheet (`core/inspector/rendering.ts`). A heading's computed size comes from its explicit `fontSize` if set, otherwise `HEADING_FONT_SIZES_EM` for its level × the page's 14px (h1 28, h2 21, h3 16.38, h4 14, h5 11.62, h6 9.38 px; default h5 and h6 therefore get `design/min-font-size`). Headings are bold (700) unless a weight is set; other text is 400. `rem` is 16px. These values are checked against computed styles in all three browsers (`tests/e2e/inspector-rendering.spec.ts`, P9-D2′).

**Interpretations (approved P9-D5, D6):**
- "Empty" means empty after trimming. A whitespace-only `href` is `design/button-no-link`, not `security/unsafe-url`. Title and description lengths count characters (code points) after trimming.
- `a11y/heading-order` never flags the first heading; empty headings still count.
- `a11y/color-contrast`, `design/min-font-size` and `design/font-family-count` apply to Heading, Text and Button. Contrast is skipped for empty text or labels. The text color is the node's own, else the page's `#000000e0` (Sections set none; a Button inherits). Ratios are compared unrounded and displayed truncated to 2 decimals.
- An unset font family counts as `system`.
- Issue ids are `<ruleId>:<nodeId|page>`; issues are ordered page first, then by node in document order, then by rule (table order).

### 12.4 Future LLM provider (interface only; not implemented)
The preferred design, when approved:
1. A **server-side** Next.js Route Handler (e.g. `app/api/inspect/route.ts`) holds the LLM API key in a **server-only environment variable** (never `NEXT_PUBLIC_*`).
2. The client provider `RemoteLlmProvider implements InspectorProvider` sends a **minimized** document (structure, text and style values; no IDs beyond opaque indices) to that route.
3. The route validates the request (Zod, size limit), applies rate limiting, calls the LLM, and **validates the LLM response with Zod** against the `Issue[]` shape before returning it. Messages are treated as plain text and rendered escaped.
4. It is enabled by a server-side feature flag. Without it, only `RuleBasedProvider` runs, so core functionality never depends on the LLM (PRD §1.5).

**Hard rule:** no API key is ever typed into, shipped to, exposed to or persisted in the browser (no localStorage, no cookies, no client bundles). "Bring your own key in the browser" is explicitly rejected (ADR-005).

---

## 13. Edge cases

| # | Case | Expected behavior | Ref |
|---|---|---|---|
| E1 | Delete the selected node | Selection repair (§5.2) | US-3 |
| E2 | Undo restores a deleted node | Node returns at its original index; selection kept or repaired | §6.2 |
| E3 | Delete the last Section | Document becomes empty; empty-canvas state with an "Add section" call to action | FR-4 |
| E4 | Add a leaf with no Sections | One atomic operation creates Section + leaf, returns the leaf's ID, one history entry | §3.4, §8.5 |
| E5 | Drop a Section into a Section, or a leaf at the root | Rejected by `canPlace`; no change; no history | §8.3 |
| E6 | Drop onto the same position | No-op; no history | §3.4 |
| E7 | Undo/redo shortcut during a drag | Ignored | §8.4 |
| E8 | Cmd/Ctrl+Z inside a text input | Native undo; document history untouched | §7 |
| E9 | Very long text (10,000 characters) | Accepted up to the limit; wraps on canvas; inspector not blocked | §3.1 |
| E10 | Broken image URL | Canvas shows a placeholder with the alt text; export keeps the URL if it is safe | FR-8 |
| E11 | Unsafe URL entered | Field warning; never rendered as a live link; inspector error | §11.5 |
| E12 | Import with duplicate IDs, an orphan node, an unknown type, or a nested Section | Rejected at schema or invariant step with a specific message | §9.3 |
| E13 | Stored or imported document with a future `schemaVersion` | Rejected; storage untouched | §9.4 |
| E14 | localStorage quota exceeded | Status `error`; in-memory document preserved | §9.5 |
| E15 | localStorage unavailable | Autosave disabled; editor fully usable; JSON export available | §9.4 |
| E16 | Edits in two tabs | Warning banner; autosave paused until the user chooses | §9.6 |
| E17 | Rapid typing across two fields | Coalescing breaks on key change, giving 2 history entries | §6.2 |
| E18 | 101st edit | Oldest entry dropped; undo depth 100 | §6.1 |
| E19 | IME composition (CJK input) | Shortcuts ignored while `isComposing` | §7 |
| E20 | Empty title or description at export | Export still succeeds (`<title></title>`); inspector errors or warnings guide the user | §12.3 |
| E21 | Duplicate a Section with many children | New IDs for all copies; invariants hold | §3.4 |
| E22 | Hydration | No storage access during render | §2.3 |

---

## 14. Testing strategy (NFR-1 – NFR-12)

### 14.1 Levels and tools
| Level | Tool / env | Scope | Location |
|---|---|---|---|
| Unit | Vitest (node env) | All of `core/`: schemas, invariants, operations, placement, history, pipeline and migrations, cssValues, escape, url, serializer, contrast, rules | `src/core/**/*.test.ts` |
| Store | Vitest (node env) | `state/` actions: `applyEdit` + history semantics table (§6.2) row by row, selection repair | `src/state/**/*.test.ts` |
| Component | Vitest (jsdom) + Testing Library + user-event + jest-dom | Field controls, properties panel generation, toolbar enable/disable, shortcut hook, recovery banners | `src/features/**/*.test.tsx` |
| Security | Vitest (jsdom for DOM parse) | §11.6 payload corpus | `src/core/export/*.security.test.ts` |
| E2E | Playwright: chromium, firefox, webkit; runs against `next build && next start` | One spec per user story US-1 … US-11, plus a keyboard-only journey. Gate stage 1: `npm run e2e:functional` (every test except `@perf`, parallel workers) | `tests/e2e/*.spec.ts` |
| Accessibility | `@axe-core/playwright` | Editor (edit and preview modes) and exported HTML loaded as a page | `tests/e2e/a11y.spec.ts` |
| Performance | Playwright + Performance API, production build | NFR-1, NFR-2, NFR-3, using a seeded 200-node fixture. Tagged `@perf`; gate stage 2: `npm run e2e:perf`, one worker, after the functional stage, so no other test competes for the CPU while latency is measured (approved P10 follow-up). Mandatory: `npm run e2e` and `npm run verify` run both stages | `tests/e2e/perf.spec.ts` |

### 14.2 Conventions
- **Determinism:** inject `clock` and `ids` into core and store; use Vitest fake timers for coalescing and debounce; Playwright seeds localStorage through `page.addInitScript`.
- **Test IDs:** `data-testid="<area>-<element>[-<qualifier>]"`, e.g. `library-item-heading`, `toolbar-undo`, `canvas-node`, `inspector-issue`. Canvas nodes also carry `data-node-id` and `data-node-type`. Prefer role- and label-based queries; use test IDs only where roles are ambiguous.
- **Drag in E2E:** reorder tests cover move buttons and keyboard drag in all browsers, plus at least one pointer drag using stepped `mouse.move`.
- **Coverage:** Vitest v8 with thresholds from NFR-7, configured in P1 and enforced in CI from P2 onwards.
  - Coverage scope: `src/**`, excluding tests, fixtures, type declarations and `src/app/**`. The `src/app` exclusion holds **only while** those files are thin framework wiring covered by E2E tests (AGENTS.md §7.11; PLAN risk R3). Business logic must stay in the tested layers.
  - Lint also bans browser globals (`window`, `document`, `localStorage`, `fetch`, `crypto`, …) and `Date.now` in `src/core/**`, which enforces the injected-dependency rule (AGENTS.md §6).
- **Evidence:** NFR measurement results are pasted into PLAN.md's evidence tables, with the date, commit (once commits exist), environment and raw numbers.

---

## 15. Extension points (post-MVP)
- **New leaf component:** a core definition, a renderer and an icon. For a schema change, bump `schemaVersion` and add a migration.
- **Nested Sections or columns:** relax `canPlace` and invariant I2, add a migration, and use nested `SortableContext`s.
- **Per-breakpoint styles:** see §10.4.
- **LLM inspector:** see §12.4.
- **Collaboration:** replace snapshot history with patch or CRDT operations (ADR-002 consequences).
