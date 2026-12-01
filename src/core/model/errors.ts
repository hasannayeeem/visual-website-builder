import type { z } from 'zod';

/** Framework-neutral validation issue (no Zod types leak to callers). */
export type ValidationIssue = { readonly path: string; readonly message: string };

/** Expected operation failures (SPEC §3.4). Programmer errors throw instead. */
export type OperationError =
  | { readonly code: 'NODE_NOT_FOUND'; readonly nodeId: string; readonly message: string }
  | { readonly code: 'INVALID_PLACEMENT'; readonly message: string }
  | {
      readonly code: 'INVALID_PROPS';
      readonly nodeId: string;
      readonly message: string;
      readonly issues: readonly ValidationIssue[];
    }
  | {
      readonly code: 'INVALID_PAGE_SETTINGS';
      readonly message: string;
      readonly issues: readonly ValidationIssue[];
    };

export const toValidationIssues = (error: z.ZodError): ValidationIssue[] =>
  error.issues.map((issue) => ({ path: issue.path.map(String).join('.'), message: issue.message }));
