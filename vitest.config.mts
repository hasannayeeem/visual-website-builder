import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const src = fileURLToPath(new URL('./src', import.meta.url));

// SPEC §14.1: node environment for pure layers, jsdom for UI and browser adapters.
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { '@': src },
  },
  test: {
    restoreMocks: true,
    unstubGlobals: true,
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          environment: 'node',
          include: ['src/core/**/*.test.ts', 'src/state/**/*.test.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'dom',
          environment: 'jsdom',
          include: ['src/features/**/*.test.{ts,tsx}', 'src/platform/**/*.test.{ts,tsx}'],
          setupFiles: ['./vitest.setup.ts'],
        },
      },
    ],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'json-summary'],
      include: ['src/**/*.{ts,tsx}'],
      exclude: [
        'src/**/*.test.{ts,tsx}',
        'src/**/__fixtures__/**',
        'src/**/*.d.ts',
        // Next.js route/layout files are thin composition roots covered by Playwright E2E.
        'src/app/**',
      ],
      // NFR-7 (PRD §4). Do not lower without human approval (AGENTS.md §8.7).
      thresholds: {
        lines: 75,
        'src/core/**': { lines: 90, branches: 85 },
      },
    },
  },
});
