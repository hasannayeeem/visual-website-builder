import { act, fireEvent, screen, within } from '@testing-library/react';
import { useEffect } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PAYLOADS } from '@/core/export/__fixtures__/payloads';
import { buildDoc } from '@/core/model/__fixtures__/builders';
import type { Node, PageDocument } from '@/core/model/schema';
import { removeNode, updateNodeProps } from '@/core/model/operations';
import { serializeEnvelope } from '@/core/persistence/envelope';
import { STORAGE_KEY } from '@/core/persistence/storage';
import { createRuleBasedProvider } from '@/core/inspector/ruleBasedProvider';
import type { InspectorProvider } from '@/core/inspector/types';
import type { EditorStore } from '@/state/editorStore';
import { INSPECTOR_DEBOUNCE_MS } from '@/state/inspectorController';
import { EditorDndProvider } from '../dnd/EditorDndProvider';
import { EditorLayout } from '../editor/EditorLayout';
import { useEditorStore } from '../editor/EditorProvider';
import { renderEditor } from '../editor/testing/renderEditor';
import { InspectorPanel } from './InspectorPanel';

/** s1: [h (h2), img (no alt), b (no link)], s2: [] ; default title, empty description. */
const DOC = buildDoc([
  {
    id: 's1',
    children: [
      { id: 'h', type: 'heading' },
      { id: 'img', type: 'image' },
      { id: 'b', type: 'button' },
    ],
  },
  { id: 's2' },
]);

function patch(doc: PageDocument, id: string, props: Record<string, unknown>): PageDocument {
  const node = doc.nodes[id];
  if (!node) throw new Error('fixture');
  return {
    ...doc,
    nodes: { ...doc.nodes, [id]: { ...node, props: { ...node.props, ...props } } as Node },
  };
}

/** No issues: one h1, a description, no empty Section. */
const CLEAN = (() => {
  const base = buildDoc([{ id: 's', children: [{ id: 'h', type: 'heading' }] }]);
  return { ...patch(base, 'h', { level: 1 }), page: { title: 'T', description: 'D', lang: 'en' } };
})();

let store: EditorStore | undefined;
function Probe() {
  const current = useEditorStore();
  useEffect(() => {
    store = current;
  });
  return null;
}
const state = () => {
  if (!store) throw new Error('store not captured');
  return store.getState();
};

const options = (doc: PageDocument, inspectorProvider?: InspectorProvider) => ({
  initial: { [STORAGE_KEY]: serializeEnvelope(doc, 'x') },
  inspectorProvider,
});

/** The whole editor: tabs, canvas, preview. Costly, so only for the integration tests. */
const setupLayout = (doc: PageDocument = DOC, inspectorProvider?: InspectorProvider) =>
  renderEditor(
    <EditorDndProvider>
      <Probe />
      <EditorLayout />
    </EditorDndProvider>,
    options(doc, inspectorProvider),
  );

/**
 * Only the panel, inside the real EditorProvider (store, persistence, inspector controller and
 * the rule-based provider), so panel behaviour is tested without rendering the whole editor.
 */
const setupPanel = (doc: PageDocument = DOC, inspectorProvider?: InspectorProvider) =>
  renderEditor(
    <>
      <Probe />
      <InspectorPanel />
    </>,
    options(doc, inspectorProvider),
  );

/** Lets the debounce fire and the provider promise settle. */
const settle = () =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(INSPECTOR_DEBOUNCE_MS + 10);
  });

const inspectorTab = () => screen.getByRole('tab', { name: /^Inspector/ });
const panel = () => screen.getByTestId('inspector-panel');
const openInspector = () => fireEvent.click(inspectorTab());

// Full-layout renders: same documented budget as EditorDndProvider.test.tsx and preview.test.tsx
// (cold AntD render under parallel coverage load; review finding F1, approved 2026-12-10).
// Assertions are unaffected.
vi.setConfig({ testTimeout: 15_000 });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  store = undefined;
});

afterEach(() => {
  vi.useRealTimers();
});

/**
 * Integration with the editor layout: tabs, the landmark name, a real canvas to scroll, preview.
 * These render the whole editor, so they are kept to the few that need it (review finding F1).
 */
describe('InspectorPanel in the editor layout (P9-D1, FR-22)', () => {
  it('Properties is the default tab; the Inspector tab shows the issue count, (0) when clean', async () => {
    setupLayout();
    await settle();
    expect(screen.getByRole('tab', { name: 'Properties' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    // DOC: description empty, no h1, empty Section s2, image alt, button no link = 5 issues.
    expect(inspectorTab()).toHaveAccessibleName('Inspector (5)');
    expect(screen.getByRole('complementary', { name: 'Properties' })).toBeInTheDocument();
    // The count follows the results: a page without issues shows (0).
    act(() => state().importDocument(CLEAN));
    await settle();
    expect(inspectorTab()).toHaveAccessibleName('Inspector (0)');
  });
  it('opening the Inspector tab sets ui.inspectorOpen and names the panel "Inspector"', async () => {
    setupLayout();
    await settle();
    openInspector();
    expect(state().ui.inspectorOpen).toBe(true);
    expect(screen.getByRole('complementary', { name: 'Inspector' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Properties' }));
    expect(state().ui.inspectorOpen).toBe(false);
  });
  it('activating an issue selects the node and scrolls it into view; focus stays (FR-22)', async () => {
    const scroll = vi.spyOn(Element.prototype, 'scrollIntoView');
    setupLayout();
    await settle();
    openInspector();
    const issue = within(panel()).getByRole('button', { name: /Image missing alt text/ });
    issue.focus();
    fireEvent.click(issue);
    expect(state().selection.selectedId).toBe('img');
    const scrolled = scroll.mock.contexts.map((el) => (el as Element).getAttribute('data-node-id'));
    expect(scrolled).toContain('img');
    expect(document.activeElement).toBe(issue);
    expect(state().ui.inspectorOpen).toBe(true);
  });
  it('is hidden and inert in preview, even when the Inspector tab is open', async () => {
    setupLayout();
    await settle();
    openInspector();
    fireEvent.click(screen.getByRole('button', { name: 'Preview' }));
    const sider = document.querySelector<HTMLElement>('[aria-label="Inspector"]');
    expect(sider).not.toBeNull();
    expect(sider).not.toBeVisible();
    expect(sider).toHaveAttribute('inert');
  });
});

/** Panel behaviour: the real provider, store and controller, without the rest of the editor. */
describe('InspectorPanel', () => {
  it('groups issues by severity: errors, warnings, info, in that order', async () => {
    setupPanel();
    await settle();
    const headings = within(panel())
      .getAllByRole('heading', { level: 3 })
      .map((h) => h.textContent);
    expect(headings).toEqual(['Errors (1)', 'Warnings (3)', 'Info (1)']);
    const errors = within(panel()).getByRole('list', { name: 'Errors' });
    expect(
      within(errors).getByRole('button', { name: /Image missing alt text/ }),
    ).toBeInTheDocument();
    expect(screen.getByTestId('inspector-summary')).toHaveTextContent(
      '1 error, 3 warnings, 1 info',
    );
  });
  it('shows the node label as text and conveys severity as text', async () => {
    setupPanel();
    await settle();
    const issue = within(panel()).getByRole('button', { name: /Image missing alt text/ });
    expect(issue).toHaveTextContent('Error');
    // P10-D7: an Image with no src and no alt is named after its placeholder text.
    expect(issue).toHaveTextContent('Image: no image set');
    expect(issue).toHaveAttribute('data-testid', 'inspector-issue');
  });
  it('page-level issues are listed but are not buttons (P9-D5)', async () => {
    setupPanel();
    await settle();
    const item = within(panel()).getByText('Page description is empty').closest('li');
    expect(item).not.toBeNull();
    expect(item?.querySelector('button')).toBeNull();
    expect(item).toHaveTextContent('Page');
  });
  it('issues are native buttons, so Enter and Space activate them (verified in E2E)', async () => {
    // jsdom does not synthesize a click from Enter/Space; real browsers do for <button>. The
    // keyboard-only US-11 path in tests/e2e/inspector.spec.ts presses both keys.
    setupPanel();
    await settle();
    for (const button of within(panel()).getAllByTestId('inspector-issue')) {
      expect(button.tagName).toBe('BUTTON');
      expect(button).toHaveAttribute('type', 'button');
      expect(button).not.toHaveAttribute('tabindex');
    }
  });
  it('when the focused issue disappears after a re-run, focus moves to the summary (P9-D7′)', async () => {
    setupPanel();
    await settle();
    const issue = within(panel()).getByRole('button', { name: /Image missing alt text/ });
    issue.focus();
    act(() => {
      state().applyEdit((doc) => updateNodeProps(doc, 'img', { alt: 'A cat' }));
    });
    await settle();
    expect(within(panel()).queryByRole('button', { name: /Image missing alt text/ })).toBeNull();
    expect(document.activeElement).toBe(screen.getByTestId('inspector-summary'));
  });
  it('shows the empty state when there are no issues', async () => {
    setupPanel(CLEAN);
    await settle();
    expect(screen.getByTestId('inspector-summary')).toHaveTextContent('No issues found');
  });
  it('an issue whose node no longer exists is not activatable until the re-run', async () => {
    setupPanel();
    await settle();
    act(() => {
      state().applyEdit((doc) => removeNode(doc, 'img'));
    });
    // Before the debounce: the old issue is still listed, but not as a button.
    expect(within(panel()).queryByRole('button', { name: /Image missing alt text/ })).toBeNull();
    expect(within(panel()).getByText('Image missing alt text')).toBeInTheDocument();
    expect(screen.getByTestId('inspector-summary')).toHaveTextContent('Inspecting');
    await settle();
    expect(within(panel()).queryByText('Image missing alt text')).toBeNull();
  });
  it('"Run" re-runs the inspector on demand', async () => {
    const real = createRuleBasedProvider();
    const analyze = vi.fn(real.analyze);
    setupPanel(DOC, { id: 'spy', analyze });
    await settle();
    const before = analyze.mock.calls.length;
    fireEvent.click(within(panel()).getByRole('button', { name: 'Run' }));
    await settle();
    expect(analyze.mock.calls.length).toBe(before + 1);
  });
});

describe('InspectorPanel: failures are never shown as current results', () => {
  it('a failed manual Run on the same document shows the failure and keeps old issues', async () => {
    const real = createRuleBasedProvider();
    let fail = false;
    const provider: InspectorProvider = {
      id: 'flaky',
      analyze: (doc, ctx) => (fail ? Promise.reject(new Error('down')) : real.analyze(doc, ctx)),
    };
    setupPanel(DOC, provider);
    await settle();
    expect(screen.queryByTestId('inspector-failed')).toBeNull();
    fail = true;
    fireEvent.click(within(panel()).getByRole('button', { name: 'Run' }));
    await settle();
    expect(screen.getByTestId('inspector-failed')).toHaveTextContent(
      'The last inspection failed. These results may be out of date.',
    );
    expect(screen.getByTestId('inspector-summary')).toHaveTextContent('Inspection failed');
    expect(screen.getByTestId('inspector-summary')).not.toHaveTextContent('No issues found');
    expect(within(panel()).getByText('Image missing alt text')).toBeInTheDocument();
    // A later successful run clears the failure.
    fail = false;
    fireEvent.click(within(panel()).getByRole('button', { name: 'Run' }));
    await settle();
    expect(screen.queryByTestId('inspector-failed')).toBeNull();
  });
});

describe('InspectorPanel: security', () => {
  it('renders payload text only as text (no injected elements or handlers)', async () => {
    const payload = PAYLOADS.join(' ').slice(0, 500);
    let doc = patch(DOC, 'b', { label: payload, href: 'javascript:alert(1)' });
    doc = patch(doc, 'img', { alt: '', src: 'javascript:alert(2)' });
    setupPanel(doc);
    await settle();
    const root = panel();
    expect(root.querySelector('script, img, iframe, svg[onload], object, embed')).toBeNull();
    for (const element of root.querySelectorAll('*')) {
      for (const attribute of element.getAttributeNames()) {
        expect(attribute.startsWith('on'), attribute).toBe(false);
      }
    }
    expect(
      within(root).getByText('Unsafe link URL; it is removed from the export'),
    ).toBeInTheDocument();
  });
});
