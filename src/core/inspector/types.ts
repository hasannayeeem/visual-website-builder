import { z } from 'zod';
import { NodeIdSchema, type PageDocument } from '../model/schema';

/**
 * Inspector contract (SPEC §12.1, FR-21, FR-23).
 *
 * `Issue` is a Zod schema so that a provider's output can be validated with the same shape it is
 * typed with. The MVP provider is local and trusted; a future remote provider must validate its
 * response with `IssueSchema.array()` before returning it (SPEC §12.4).
 */

export const ISSUE_CATEGORIES = ['a11y', 'seo', 'design', 'security'] as const;
export const ISSUE_SEVERITIES = ['error', 'warning', 'info'] as const;

export const IssueSchema = z.strictObject({
  id: z.string().min(1),
  ruleId: z.string().min(1),
  category: z.enum(ISSUE_CATEGORIES),
  severity: z.enum(ISSUE_SEVERITIES),
  /** Plain text. Never contains user content (P9-D7); rendered as text, never as HTML. */
  message: z.string().min(1),
  help: z.string().optional(),
  nodeId: NodeIdSchema.nullable(),
  /** The provider's `id`. */
  source: z.string().min(1),
});
export type Issue = z.infer<typeof IssueSchema>;
export type IssueCategory = Issue['category'];
export type IssueSeverity = Issue['severity'];

/** What a rule reports; the provider adds `id` and `source`. */
export type Finding = Omit<Issue, 'id' | 'source'>;

/** A pure, synchronous check. Each rule reports at most one finding per node, or one for the page. */
export type Rule = {
  readonly id: string;
  readonly category: IssueCategory;
  /** The rule's usual severity; a finding may carry a different one (`seo/title`). */
  readonly severity: IssueSeverity;
  check(doc: PageDocument): Finding[];
};

/**
 * Analyses a document (SPEC §12.1). The MVP ships exactly one implementation,
 * `createRuleBasedProvider` (US-12).
 *
 * The future LLM provider boundary (SPEC §12.4, ADR-005). Not implemented, and no code for it
 * exists. When approved, it would be:
 * 1. a server-side Next.js Route Handler (e.g. `app/api/inspect/route.ts`) that holds the API key
 *    in a server-only environment variable, never a `NEXT_PUBLIC_*` one;
 * 2. a client `RemoteLlmProvider implements InspectorProvider` that sends a minimized document
 *    (structure, text and style values; opaque indices instead of IDs) to that route;
 * 3. the route validates the request (Zod, size limit), rate-limits, calls the model, and validates
 *    the model's answer against `IssueSchema.array()`; messages stay plain text, rendered escaped;
 * 4. a server-side feature flag; without it only the rule-based provider runs.
 * No API key is ever typed into, shipped to, exposed to or stored in the browser.
 */
export interface InspectorProvider {
  readonly id: string;
  /** Rejects if `signal` is aborted; the caller ignores the results of superseded runs. */
  analyze(doc: PageDocument, ctx: { readonly signal: AbortSignal }): Promise<Issue[]>;
}
