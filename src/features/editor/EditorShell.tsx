'use client';

import { Layout, Typography } from 'antd';

const { Header, Sider, Content } = Layout;

/**
 * P1 placeholder layout: establishes the three editor regions (SPEC §2.1, features/editor).
 * Library, canvas and properties are implemented in P5.
 */
export function EditorShell() {
  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Header style={{ display: 'flex', alignItems: 'center' }}>
        <Typography.Title level={1} style={{ color: '#fff', margin: 0, fontSize: 20 }}>
          AI-Assisted Website Builder
        </Typography.Title>
      </Header>
      <Layout>
        <Sider theme="light" width={240} aria-label="Component library" role="complementary">
          <Typography.Paragraph style={{ padding: 16 }}>Component library</Typography.Paragraph>
        </Sider>
        <Content role="main" aria-label="Canvas" style={{ padding: 24 }}>
          <Typography.Paragraph data-testid="canvas-placeholder">
            The editor canvas will appear here.
          </Typography.Paragraph>
        </Content>
        <Sider theme="light" width={300} aria-label="Properties" role="complementary">
          <Typography.Paragraph style={{ padding: 16 }}>Properties</Typography.Paragraph>
        </Sider>
      </Layout>
    </Layout>
  );
}
