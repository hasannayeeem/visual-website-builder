import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

/**
 * Ant Design reports deprecated or invalid API usage only through development-mode console
 * warnings: they are stripped from the production build that E2E runs against, and Vitest
 * hides console output of passing tests. So a component test that triggers one fails here
 * (P5 manual-review finding). Messages still print; nothing is suppressed.
 */
const ANTD_WARNING = /\[antd[:\]]/;
const antdWarnings: string[] = [];
const recordAntdWarnings =
  (original: (...args: unknown[]) => void) =>
  (...args: unknown[]) => {
    const text = args.map((arg) => (typeof arg === 'string' ? arg : String(arg))).join(' ');
    if (ANTD_WARNING.test(text)) antdWarnings.push(text);
    original(...args);
  };
console.error = recordAntdWarnings(console.error.bind(console));
console.warn = recordAntdWarnings(console.warn.bind(console));

afterEach(() => {
  cleanup();
  const found = antdWarnings.splice(0);
  if (found.length > 0) {
    throw new Error(`Ant Design warning(s) during this test:\n${[...new Set(found)].join('\n')}`);
  }
});

// jsdom does not implement matchMedia; Ant Design's responsive utilities require it.
if (typeof window !== 'undefined' && !window.matchMedia) {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: (query: string): MediaQueryList => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }),
  });
}

// jsdom does not implement ResizeObserver; AntD's auto-sizing TextArea and Select need it.
if (typeof window !== 'undefined' && !('ResizeObserver' in window)) {
  class ResizeObserverStub {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  Object.defineProperty(window, 'ResizeObserver', { writable: true, value: ResizeObserverStub });
}

// jsdom does not implement scrollIntoView; dnd-kit scrolls the dragged node into view.
if (typeof Element !== 'undefined' && !Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = function scrollIntoView(): void {};
}
