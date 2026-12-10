import { safeUrl } from '@/core/export/url';
import { registry } from '@/core/registry';
import type { Node } from '@/core/model/schema';

const SUMMARY_MAX = 40;

const normalize = (text: string): string => text.trim().replace(/\s+/g, ' ');

const shorten = (text: string): string =>
  text.length > SUMMARY_MAX ? `${text.slice(0, SUMMARY_MAX)}…` : text;

/**
 * What an Image shows when there is no picture (P10-D7): its alt text, or why there is none.
 * The canvas placeholder shows exactly this text, and the select target's name is built from
 * it, so the accessible name always contains the visible text (WCAG 2.5.3 label in name).
 */
export function imageDescription(props: { readonly src: string; readonly alt: string }): string {
  return (
    normalize(props.alt) || (safeUrl(props.src, 'image') === null ? 'no image set' : 'no alt text')
  );
}

/** The node's own text content, whitespace collapsed (empty for Sections). */
function visibleText(node: Node): string {
  switch (node.type) {
    case 'heading':
    case 'text':
      return normalize(node.props.text);
    case 'button':
      return normalize(node.props.label);
    case 'image':
      return imageDescription(node.props);
    case 'section':
      return '';
  }
}

/** Short plain-text summary of a node's visible content, for accessible names. */
export function nodeSummary(node: Node): string {
  return shorten(visibleText(node)) || '(empty)';
}

/**
 * The short label used for a node's drag handle, node toolbar, announcements and the inspector:
 * "Section 2" (1-based root position) or "Heading: Welcome".
 */
export function nodeLabel(node: Node, sectionIndex = 0): string {
  return node.type === 'section'
    ? `Section ${sectionIndex + 1}`
    : `${registry[node.type].label}: ${nodeSummary(node)}`;
}

/**
 * The accessible name of a node's canvas select target (P10-D7). The target wraps the node's
 * visible content, so the name contains that text in full rather than the shortened summary
 * (WCAG 2.5.3; axe `label-content-name-mismatch`).
 */
export function selectTargetName(node: Node, sectionIndex = 0): string {
  return node.type === 'section'
    ? `Section ${sectionIndex + 1}`
    : `${registry[node.type].label}: ${visibleText(node) || '(empty)'}`;
}
