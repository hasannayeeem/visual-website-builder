import type { z } from 'zod';
import type { ValidationIssue } from '../model/errors';
import type { InvariantViolation } from '../model/invariants';

/**
 * Persistence errors: a discriminated union of plain objects returned in Result
 * (approved P4-D4). Messages are plain text; echoed values are bounded previews
 * with control and bidi characters escaped (approved M5), so they are safe to
 * render as text. They must never be rendered as HTML.
 */

export type ParseError = { readonly kind: 'parse'; readonly message: string };
export type TooLargeError = {
  readonly kind: 'tooLarge';
  readonly message: string;
  readonly bytes: number;
  readonly maxBytes: number;
};
export type EnvelopeError = {
  readonly kind: 'envelope';
  readonly message: string;
  readonly issues: readonly ValidationIssue[];
};
export type UnsupportedVersionError = {
  readonly kind: 'unsupportedVersion';
  readonly message: string;
  readonly version: number;
  readonly supported: number;
};
export type MigrationError = {
  readonly kind: 'migration';
  readonly message: string;
  readonly fromVersion: number;
  /** The version the failing step started from (vN of vN → vN+1), or fromVersion for its own schema. */
  readonly step: number;
  readonly issues: readonly ValidationIssue[];
};
export type SchemaError = {
  readonly kind: 'schema';
  readonly message: string;
  readonly issues: readonly ValidationIssue[];
};
export type InvariantError = {
  readonly kind: 'invariant';
  readonly message: string;
  readonly violations: readonly InvariantViolation[];
};

/** Pipeline failures (SPEC §9.3 steps 1–6). */
export type LoadError =
  | ParseError
  | TooLargeError
  | EnvelopeError
  | UnsupportedVersionError
  | MigrationError
  | SchemaError
  | InvariantError;

export type StorageUnavailableError = {
  readonly kind: 'storageUnavailable';
  readonly message: string;
};
export type QuotaExceededError = { readonly kind: 'quotaExceeded'; readonly message: string };
export type StorageError = StorageUnavailableError | QuotaExceededError;

export type NotFoundError = {
  readonly kind: 'notFound';
  readonly message: string;
  readonly key: string;
};
export type FileReadError = { readonly kind: 'fileRead'; readonly message: string };

export type PersistenceError = LoadError | StorageError | NotFoundError | FileReadError;

export const MAX_ISSUES = 20;
export const PREVIEW_MAX_CHARS = 60;
const MESSAGE_MAX_CHARS = 200;

/** Control, format (incl. bidi overrides, zero-width) and line/paragraph separators. */
const INVISIBLE = /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu;

const escapeInvisible = (text: string): string =>
  text.replace(
    INVISIBLE,
    (char) => `\\u${(char.codePointAt(0) ?? 0).toString(16).padStart(4, '0')}`,
  );

const truncate = (text: string, max: number): string =>
  text.length > max ? `${text.slice(0, max)}…` : text;

/** A bounded, single-line, plain-text preview of a rejected value. */
export function previewValue(value: unknown): string {
  if (typeof value === 'string')
    return escapeInvisible(JSON.stringify(truncate(value, PREVIEW_MAX_CHARS)));
  if (Array.isArray(value)) return `array(${value.length})`;
  if (value !== null && typeof value === 'object') return 'object';
  return String(value);
}

/** Dot-joined path with each segment bounded and escaped. */
export function formatPath(path: readonly PropertyKey[]): string {
  if (path.length === 0) return '(root)';
  return path
    .map((segment) => escapeInvisible(truncate(String(segment), PREVIEW_MAX_CHARS)))
    .join('.');
}

/** Converts Zod issues to bounded ValidationIssues (at most MAX_ISSUES plus a summary). */
export function toBoundedIssues(error: z.ZodError): ValidationIssue[] {
  const issues: ValidationIssue[] = error.issues.slice(0, MAX_ISSUES).map((issue) => {
    const message = escapeInvisible(truncate(issue.message, MESSAGE_MAX_CHARS));
    const received =
      'input' in issue && issue.input !== undefined
        ? ` (received ${previewValue(issue.input)})`
        : '';
    return { path: formatPath(issue.path), message: `${message}${received}` };
  });
  const omitted = error.issues.length - MAX_ISSUES;
  if (omitted > 0) issues.push({ path: '(more)', message: `${omitted} more issues not shown` });
  return issues;
}
