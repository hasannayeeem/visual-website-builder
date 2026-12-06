'use client';

import { Layout, Typography } from 'antd';
import { ImportExportButtons } from '../persistence/ImportExportButtons';
import { PersistenceBanners } from '../persistence/PersistenceBanners';
import { Canvas } from './canvas/Canvas';
import { LibraryPanel } from './LibraryPanel';
import { PropertiesPanel } from './properties/PropertiesPanel';
import { useEditorShortcuts } from './shortcuts/useEditorShortcuts';
import { StatusBar } from './StatusBar';
import { Toolbar } from './Toolbar';

const { Header, Sider, Content, Footer } = Layout;

/** Editor layout: toolbar, banners, library, canvas, properties, status bar. */
export function EditorLayout() {
  useEditorShortcuts();
  return (
    <Layout style={{ height: '100vh' }}>
      <Header
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 24,
          background: '#fff',
          borderBottom: '1px solid #f0f0f0',
          paddingInline: 16,
        }}
      >
        <Typography.Title level={1} style={{ margin: 0, fontSize: 18, whiteSpace: 'nowrap' }}>
          AI-Assisted Website Builder
        </Typography.Title>
        <Toolbar extra={<ImportExportButtons />} />
      </Header>
      <PersistenceBanners />
      <Layout style={{ minHeight: 0 }}>
        <Sider
          theme="light"
          width={220}
          role="complementary"
          aria-label="Component library"
          style={{ borderRight: '1px solid #f0f0f0', overflow: 'auto' }}
        >
          <LibraryPanel />
        </Sider>
        <Content role="main" aria-label="Editor" style={{ padding: 24, overflow: 'auto' }}>
          <Canvas />
        </Content>
        <Sider
          theme="light"
          width={320}
          role="complementary"
          aria-label="Properties"
          style={{ borderLeft: '1px solid #f0f0f0', overflow: 'auto' }}
        >
          <PropertiesPanel />
        </Sider>
      </Layout>
      <Footer style={{ padding: 0, borderTop: '1px solid #f0f0f0', background: '#fff' }}>
        <StatusBar />
      </Footer>
    </Layout>
  );
}
