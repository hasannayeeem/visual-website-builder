import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * US-12 / FR-23 / SPEC §12.4: no API key input, storage or client-side environment variable in
 * any build. Scans every application source file (tests and fixtures excluded). `src/` is the
 * whole client: there is no server code (no Route Handlers) in the MVP.
 */

const SRC = join(__dirname, '..', '..');

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === '__fixtures__' ? [] : sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const FILES = sourceFiles(SRC).map((path) => ({
  path: relative(SRC, path),
  text: readFileSync(path, 'utf8'),
}));

/** Code lines only: documentation comments may state the rule ("never NEXT_PUBLIC_*"). */
const offenders = (pattern: RegExp, allow: (line: string) => boolean = () => false) =>
  FILES.flatMap((file) =>
    file.text
      .split('\n')
      .map((line, index) => ({ line: line.trim(), index }))
      .filter(({ line }) => !/^(\/\/|\*|\/\*)/.test(line))
      .filter(({ line }) => pattern.test(line) && !allow(line))
      .map(({ line, index }) => `${file.path}:${index + 1}: ${line}`),
  );

describe('no client-side secrets (US-12)', () => {
  it('scans the application sources', () => {
    expect(FILES.length).toBeGreaterThan(50);
    expect(FILES.some((file) => file.path === join('core', 'inspector', 'types.ts'))).toBe(true);
  });

  it('uses no NEXT_PUBLIC_ variable', () => {
    expect(offenders(/NEXT_PUBLIC_/)).toEqual([]);
  });

  it('reads no environment variable other than NODE_ENV', () => {
    expect(
      offenders(/process\.env/, (line) =>
        [...line.matchAll(/process\.env(?:\.([A-Za-z_]+)|\[)/g)].every((m) => m[1] === 'NODE_ENV'),
      ),
    ).toEqual([]);
  });

  it('has no API-key or secret handling in code', () => {
    expect(offenders(/api[_-]?key|apikey|secret|bearer|authorization/i)).toEqual([]);
  });
});
