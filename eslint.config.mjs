import { defineConfig, globalIgnores } from 'eslint/config';
import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';
import prettier from 'eslint-config-prettier/flat';

// ---------------------------------------------------------------------------
// Layer boundaries — SPEC §2.2, AGENTS.md §7.1 (NFR-10).
// Each layer lists what it must NOT import. Patterns cover both the `@/` alias
// and relative paths so a boundary cannot be bypassed with `../../`.
// ---------------------------------------------------------------------------

const UI_FRAMEWORKS = [
  { group: ['react', 'react/*', 'react-dom', 'react-dom/*'], message: 'UI framework import.' },
  { group: ['next', 'next/*'], message: 'Next.js import.' },
  { group: ['antd', 'antd/*', '@ant-design/*'], message: 'Ant Design import.' },
  { group: ['@dnd-kit/*'], message: 'dnd-kit import.' },
];

const layer = (name) => ({
  group: [`@/${name}`, `@/${name}/*`, `**/${name}/*`],
  message: `Layer boundary: importing from src/${name} is not allowed here (SPEC §2.2).`,
});

const boundary = (files, patterns, paths = []) => ({
  files,
  rules: {
    'no-restricted-imports': ['error', { patterns, paths }],
  },
});

export default defineConfig([
  ...nextVitals,
  ...nextTs,

  // Project-wide rules
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': ['error', { fixStyle: 'inline-type-imports' }],
      'react/no-danger': 'error', // SPEC §11 / AGENTS.md §7.7 — never dangerouslySetInnerHTML
      'no-console': ['error', { allow: ['warn', 'error'] }],
    },
  },

  // core/: pure TypeScript — only `zod` and other core modules.
  boundary(
    ['src/core/**/*.{ts,tsx}'],
    [
      ...UI_FRAMEWORKS,
      { group: ['zustand', 'zustand/*'], message: 'State library import.' },
      layer('state'),
      layer('platform'),
      layer('features'),
      layer('app'),
    ],
  ),
  {
    files: ['src/core/**/*.{ts,tsx}'],
    ignores: ['src/core/**/*.test.ts'],
    rules: {
      // Determinism and framework independence: inject clock/ids/storage instead (AGENTS.md §6).
      'no-restricted-globals': [
        'error',
        ...[
          'window',
          'document',
          'localStorage',
          'sessionStorage',
          'navigator',
          'location',
          'fetch',
          'XMLHttpRequest',
          'crypto',
        ].map((name) => ({
          name,
          message: 'core/ must not use browser or platform globals (SPEC §2.2).',
        })),
      ],
      'no-restricted-properties': [
        'error',
        { object: 'Date', property: 'now', message: 'Inject a Clock instead (AGENTS.md §6).' },
      ],
    },
  },

  // state/: core + zustand/vanilla only.
  boundary(
    ['src/state/**/*.{ts,tsx}'],
    [...UI_FRAMEWORKS, layer('platform'), layer('features'), layer('app')],
    [
      { name: 'zustand', message: 'Use `zustand/vanilla` in src/state (SPEC §5.1).' },
      { name: 'zustand/react', message: 'Use `zustand/vanilla` in src/state (SPEC §5.1).' },
    ],
  ),

  // platform/: browser adapters; core types only.
  boundary(
    ['src/platform/**/*.{ts,tsx}'],
    [
      ...UI_FRAMEWORKS,
      { group: ['zustand', 'zustand/*'], message: 'State library import.' },
      layer('state'),
      layer('features'),
      layer('app'),
    ],
  ),

  // features/: may use everything except app/.
  boundary(['src/features/**/*.{ts,tsx}'], [layer('app')]),

  // app/: routes compose features; no direct core access.
  boundary(['src/app/**/*.{ts,tsx}'], [layer('core')]),

  // Config files and tests run in Node.
  {
    files: ['*.config.{ts,mts,mjs}', 'tests/**/*.ts'],
    rules: { 'no-console': 'off' },
  },

  prettier,

  globalIgnores([
    '.next/**',
    'out/**',
    'build/**',
    'coverage/**',
    'playwright-report/**',
    'test-results/**',
    'next-env.d.ts',
  ]),
]);
