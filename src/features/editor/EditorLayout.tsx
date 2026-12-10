'use client';

import { ConfigProvider, Layout, Tabs, Typography, type ThemeConfig } from 'antd';
import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { InspectorPanel } from '../inspector/InspectorPanel';
import { ImportExportButtons } from '../persistence/ImportExportButtons';
import { PersistenceBanners } from '../persistence/PersistenceBanners';
import { Canvas } from './canvas/Canvas';
import { contentBox, fitScale, scalePercent } from './canvas/fit';
import type { Breakpoint } from '@/state/editorStore';
import { useEditor, useEditorStore } from './EditorProvider';
import { LibraryPanel } from './LibraryPanel';
import { frameWidth } from './preview/breakpoints';
import { PreviewBar } from './preview/PreviewBar';
import { PropertiesPanel } from './properties/PropertiesPanel';
import { useEditorShortcuts } from './shortcuts/useEditorShortcuts';
import { StatusBar } from './StatusBar';
import { Toolbar } from './Toolbar';

const { Header, Sider, Content, Footer } = Layout;

/**
 * Panel tabs meet WCAG AA (found by the P9 axe test): AntD's selected-tab blue #1677ff is 4.1:1
 * on white. The same darker steps as the header buttons (P7): #0958d9 ≈ 6.2:1, hover #003eb3,
 * active #002c8c.
 */
const TABS_AA: ThemeConfig = {
  components: {
    Tabs: {
      itemSelectedColor: '#0958d9',
      itemHoverColor: '#003eb3',
      itemActiveColor: '#002c8c',
      inkBarColor: '#0958d9',
    },
  },
};

const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), Math.max(max, 0));

/** The fit scale for a breakpoint in the work area: the same computation the canvas applies
 *  (P7-D9), measured now rather than read back from the canvas. */
const scaleIn = (area: HTMLElement, breakpoint: Breakpoint) =>
  fitScale(contentBox(area).width, frameWidth(breakpoint));

/** Editor layout: toolbar, banners, library, canvas, properties, status bar. */
export function EditorLayout() {
  useEditorShortcuts();
  const store = useEditorStore();
  const preview = useEditor((s) => s.ui.mode === 'preview');
  const inspectorOpen = useEditor((s) => s.ui.inspectorOpen);
  const issueCount = useEditor((s) => s.inspector.issues.length);
  const workArea = useRef<HTMLElement>(null);
  const savedScroll = useRef<{ left: number; top: number } | null>(null);
  const previousPreview = useRef(preview);
  const [scale, setScale] = useState(1);

  // Saved before the mode changes: once the preview tree is rendered, the browser may already
  // have clamped the scroll position to the (different) preview content. Saved in page units
  // (pixels ÷ scale), so it is restored correctly even if the scale changed meanwhile.
  const enterPreview = () => {
    const area = workArea.current;
    if (area) {
      const s = scaleIn(area, store.getState().ui.breakpoint);
      savedScroll.current = { left: area.scrollLeft / s, top: area.scrollTop / s };
    } else {
      savedScroll.current = null;
    }
    store.getState().setMode('preview');
  };

  // Scroll and focus on a real mode change only (P7-D6). The previous-mode ref makes this a
  // no-op on mount and on StrictMode's repeated effects. The breakpoint is never touched: one
  // chosen in preview is kept.
  useLayoutEffect(() => {
    if (previousPreview.current === preview) return;
    previousPreview.current = preview;
    const area = workArea.current;
    if (preview) {
      if (area) [area.scrollLeft, area.scrollTop] = [0, 0];
      document.querySelector<HTMLElement>('[data-testid="preview-exit"]')?.focus();
      return;
    }
    const saved = savedScroll.current;
    savedScroll.current = null;
    if (area && saved) {
      // The canvas has already applied the edit-mode scale (its layout effect runs first).
      const s = scaleIn(area, store.getState().ui.breakpoint);
      area.scrollLeft = clamp(Math.round(saved.left * s), area.scrollWidth - area.clientWidth);
      area.scrollTop = clamp(Math.round(saved.top * s), area.scrollHeight - area.clientHeight);
    }
    document.querySelector<HTMLElement>('[data-testid="toolbar-preview"]')?.focus();
  }, [preview, store]);

  // Preview keeps both panels mounted (drafts and panel scroll survive) but hidden and inert,
  // so nothing in them can be focused, clicked or dragged (P7-D4, P7-D5).
  const panel = (style: CSSProperties) => ({
    style: preview ? { ...style, display: 'none' } : style,
    inert: preview,
  });

  const title = (
    <Typography.Title
      level={1}
      style={{ margin: 0, marginInlineEnd: 8, fontSize: 18, whiteSpace: 'nowrap' }}
    >
      Visual Website Builder
    </Typography.Title>
  );

  return (
    <Layout style={{ height: '100vh' }}>
      <Header
        style={{
          // AntD fixes the header at height and line-height 64px. When the toolbar wraps on
          // narrower windows, that clipped the rows above the viewport and painted them over the
          // editor, and the inherited 64px line-height made each wrapped row ~66px tall. The
          // header now grows with its content, keeping 64px as the single-row height.
          height: 'auto',
          minHeight: 64,
          lineHeight: 'normal',
          paddingBlock: 8,
          display: 'flex',
          alignItems: 'center',
          background: '#fff',
          borderBottom: '1px solid #f0f0f0',
          paddingInline: 16,
        }}
      >
        {/* The title leads the bar's start group, so the width selector centres in the header. */}
        {preview ? (
          <PreviewBar title={title} />
        ) : (
          <Toolbar title={title} extra={<ImportExportButtons />} onPreview={enterPreview} />
        )}
      </Header>
      <PersistenceBanners />
      <Layout style={{ minHeight: 0 }}>
        <Sider
          theme="light"
          width={220}
          role="complementary"
          aria-label="Component library"
          {...panel({ borderRight: '1px solid #f0f0f0', overflow: 'auto' })}
        >
          <LibraryPanel />
        </Sider>
        <Content
          ref={workArea}
          role="main"
          aria-label="Editor"
          // A stable gutter: a vertical scrollbar appearing never narrows the area, so it can't
          // change the fit scale and make the layout oscillate (P7-D9).
          style={{ padding: 24, overflow: 'auto', scrollbarGutter: 'stable' }}
        >
          <Canvas onScaleChange={setScale} />
        </Content>
        {/* Properties and the inspector share the right panel as tabs, so the header is untouched
            (P9-D1). `ui.inspectorOpen` is the active tab; the landmark is named after it. */}
        <Sider
          theme="light"
          width={320}
          role="complementary"
          aria-label={inspectorOpen ? 'Inspector' : 'Properties'}
          {...panel({ borderLeft: '1px solid #f0f0f0', overflow: 'auto' })}
        >
          <ConfigProvider theme={TABS_AA}>
            <Tabs
              activeKey={inspectorOpen ? 'inspector' : 'properties'}
              onChange={(key) => {
                if ((key === 'inspector') !== store.getState().ui.inspectorOpen) {
                  store.getState().toggleInspector();
                }
              }}
              tabBarStyle={{ paddingInline: 16, marginBottom: 0 }}
              items={[
                { key: 'properties', label: 'Properties', children: <PropertiesPanel /> },
                {
                  key: 'inspector',
                  label: `Inspector (${issueCount})`,
                  children: <InspectorPanel />,
                },
              ]}
            />
          </ConfigProvider>
        </Sider>
      </Layout>
      <Footer
        style={{
          padding: 0,
          borderTop: '1px solid #f0f0f0',
          background: '#fff',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
        }}
      >
        <StatusBar />
        {/* Read-only and outside the live status region (P7-D9): resizing never announces.
            The end padding keeps it clear of the Next.js dev indicator (bottom-right). */}
        <Typography.Text
          data-testid="canvas-scale"
          title="The canvas is scaled to fit the work area (never above 100%)"
          style={{ color: '#595959', margin: '4px 64px 4px 16px', whiteSpace: 'nowrap' }}
        >
          Canvas {scalePercent(scale)}%
        </Typography.Text>
      </Footer>
    </Layout>
  );
}
