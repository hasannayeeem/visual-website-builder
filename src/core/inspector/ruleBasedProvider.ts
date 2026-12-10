import type { PageDocument } from '../model/schema';
import { RULES } from './rules';
import { nodesInOrder } from './rules/walk';
import type { InspectorProvider, Issue, Rule } from './types';

export const RULE_BASED_PROVIDER_ID = 'rule-based';

/** The rejection for a cancelled run; callers ignore superseded runs anyway (P9-D3′). */
export class InspectionAbortedError extends Error {
  override readonly name = 'AbortError';
  constructor() {
    super('Inspection aborted');
  }
}

/**
 * The MVP's only provider (SPEC §12.1). It runs every rule synchronously and wraps the result in
 * a Promise to fit the interface. Issues are ordered page first, then by node in document order,
 * then by rule order (P9-D6), and get the deterministic id `<ruleId>:<nodeId|page>`.
 */
export function createRuleBasedProvider(rules: readonly Rule[] = RULES): InspectorProvider {
  const analyzeNow = (doc: PageDocument, signal: AbortSignal): Issue[] => {
    if (signal.aborted) throw new InspectionAbortedError();
    const position = new Map(nodesInOrder(doc).map((node, index) => [node.id, index]));
    const rank = (nodeId: string | null) =>
      nodeId === null ? -1 : (position.get(nodeId) ?? Number.MAX_SAFE_INTEGER);
    const issues = rules
      .flatMap((rule) => rule.check(doc))
      // Array.prototype.sort is stable, so rule order is kept within one node.
      .sort((a, b) => rank(a.nodeId) - rank(b.nodeId))
      .map((finding): Issue => ({
        ...finding,
        id: `${finding.ruleId}:${finding.nodeId ?? 'page'}`,
        source: RULE_BASED_PROVIDER_ID,
      }));
    if (signal.aborted) throw new InspectionAbortedError();
    return issues;
  };

  return {
    id: RULE_BASED_PROVIDER_ID,
    analyze: (doc, { signal }) => {
      try {
        return Promise.resolve(analyzeNow(doc, signal));
      } catch (error) {
        return Promise.reject(error instanceof Error ? error : new Error(String(error)));
      }
    },
  };
}
