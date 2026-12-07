import { ConfigProvider, type ThemeConfig } from 'antd';
import type { CSSProperties, ReactNode } from 'react';

/**
 * Header buttons meet WCAG AA in every state (found by the axe tests). AntD's primary blue gives
 * white text 4.1:1, and its hover blue (also the hover text of default buttons) 3.0:1. Darker
 * steps of the same blue palette, for the header only: #0958d9 ≈ 6.2:1, hover #003eb3 ≈ 9.0:1,
 * active #002c8c ≈ 12.1:1.
 */
const BUTTONS_AA: ThemeConfig = {
  components: {
    Button: {
      colorPrimary: '#0958d9',
      colorPrimaryHover: '#003eb3',
      colorPrimaryActive: '#002c8c',
    },
  },
};

const row: CSSProperties = {
  flex: 1,
  minWidth: 0,
  display: 'flex',
  flexWrap: 'wrap',
  alignItems: 'center',
  columnGap: 16,
  rowGap: 8,
};
const group: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  whiteSpace: 'nowrap',
};
// Both sides grow equally from zero, so the centre group sits in the middle of the header as
// long as each side's content fits in its half. A group never wraps internally (its minimum
// width is its content), so when the row is too narrow whole groups move to a new row instead
// of being clipped; the header's height grows with them (EditorLayout).
const side: CSSProperties = { ...group, flex: '1 1 0px' };

/** The header's toolbar layout, shared by edit and preview mode: start | centre | end. */
export function HeaderBar({
  label,
  start,
  center,
  end,
}: {
  label: string;
  start: ReactNode;
  center: ReactNode;
  end: ReactNode;
}) {
  return (
    // Header tooltips ignore the pointer: in the wrapped (two-row) header a tooltip opens over
    // the row below, and a hoverable tooltip would stay open and block the control under it.
    <ConfigProvider theme={BUTTONS_AA} tooltip={{ styles: { root: { pointerEvents: 'none' } } }}>
      <div role="toolbar" aria-label={label} style={row}>
        <div data-header-group="start" style={side}>
          {start}
        </div>
        <div data-header-group="center" style={{ ...group, flex: 'none' }}>
          {center}
        </div>
        <div data-header-group="end" style={{ ...side, justifyContent: 'flex-end' }}>
          {end}
        </div>
      </div>
    </ConfigProvider>
  );
}
