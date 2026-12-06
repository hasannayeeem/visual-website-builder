import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { MAX_ISSUES, PREVIEW_MAX_CHARS, formatPath, previewValue, toBoundedIssues } from './errors';

describe('previewValue (bounded, plain-text-safe previews, M5)', () => {
  it('quotes strings and shows primitives as-is', () => {
    expect(previewValue('bad id')).toBe('"bad id"');
    expect(previewValue(42)).toBe('42');
    expect(previewValue(true)).toBe('true');
    expect(previewValue(null)).toBe('null');
    expect(previewValue(undefined)).toBe('undefined');
  });

  it('summarizes objects and arrays without echoing their contents', () => {
    expect(previewValue({ secret: 'x' })).toBe('object');
    expect(previewValue([1, 2, 3])).toBe('array(3)');
  });

  it(`truncates long strings to ${PREVIEW_MAX_CHARS} characters`, () => {
    const preview = previewValue('x'.repeat(10_000));
    expect(preview).toBe(`"${'x'.repeat(PREVIEW_MAX_CHARS)}…"`);
  });

  it.each([
    ['newline and tab', 'a\nb\tc', '"a\\nb\\tc"'],
    ['NUL', 'a\u0000b', '"a\\u0000b"'],
    ['DEL / C1 control', 'a\u007fb\u0085', '"a\\u007fb\\u0085"'],
    ['RTL override', 'a‮b', '"a\\u202eb"'],
    ['zero-width space', 'a​b', '"a\\u200bb"'],
    ['line separator', 'a b', '"a\\u2028b"'],
  ])('escapes %s so previews render as one visible line', (_label, input, expected) => {
    expect(previewValue(input)).toBe(expected);
  });

  it('leaves HTML-like text as plain text (rendered escaped by the UI, never as HTML)', () => {
    expect(previewValue('<script>')).toBe('"<script>"');
  });
});

describe('formatPath', () => {
  it('joins segments with dots and bounds and escapes each segment', () => {
    expect(formatPath(['nodes', 'a', 'props', 0])).toBe('nodes.a.props.0');
    expect(formatPath([])).toBe('(root)');
    expect(formatPath(['x'.repeat(500)])).toBe(`${'x'.repeat(PREVIEW_MAX_CHARS)}…`);
    expect(formatPath(['a‮b'])).toBe('a\\u202eb');
  });
});

describe('toBoundedIssues', () => {
  const schema = z.strictObject({ ids: z.array(z.string().regex(/^[a-z]+$/)) });

  it('includes the path, message and a preview of the rejected value', () => {
    const result = schema.safeParse({ ids: ['ok', 'Bad Id'] }, { reportInput: true });
    if (result.success) throw new Error('expected failure');
    expect(toBoundedIssues(result.error)).toEqual([
      { path: 'ids.1', message: expect.stringContaining('(received "Bad Id")') },
    ]);
  });

  it(`keeps at most ${MAX_ISSUES} issues and says how many were omitted`, () => {
    const many = Array.from({ length: 50 }, () => 'X');
    const result = schema.safeParse({ ids: many }, { reportInput: true });
    if (result.success) throw new Error('expected failure');
    const issues = toBoundedIssues(result.error);
    expect(issues).toHaveLength(MAX_ISSUES + 1);
    expect(issues[MAX_ISSUES]).toEqual({ path: '(more)', message: '30 more issues not shown' });
  });

  it('omits the preview when the issue carries no input', () => {
    const error = new z.ZodError([{ code: 'custom', path: ['a'], message: 'Bad' }]);
    expect(toBoundedIssues(error)).toEqual([{ path: 'a', message: 'Bad' }]);
  });
});
