import { registry } from '@/core/registry';
import type { Node } from '@/core/model/schema';

const SUMMARY_MAX = 40;

/** Short plain-text summary of a node's visible content, for accessible names. */
export function nodeSummary(node: Node): string {
  const text =
    node.type === 'heading' || node.type === 'text'
      ? node.props.text
      : node.type === 'button'
        ? node.props.label
        : node.type === 'image'
          ? node.props.alt
          : '';
  const trimmed = text.trim().replace(/\s+/g, ' ');
  if (!trimmed) return '(empty)';
  return trimmed.length > SUMMARY_MAX ? `${trimmed.slice(0, SUMMARY_MAX)}…` : trimmed;
}

/**
 * The label used for a node's select target, drag handle and announcements:
 * "Section 2" (1-based root position) or "Heading: Welcome".
 */
export function nodeLabel(node: Node, sectionIndex = 0): string {
  return node.type === 'section'
    ? `Section ${sectionIndex + 1}`
    : `${registry[node.type].label}: ${nodeSummary(node)}`;
}
