import { getNode } from './queries';
import type { NodeId, PageDocument } from './schema';

export type InvariantCode =
  | 'I1_ROOT_MISSING'
  | 'I1_ROOT_NOT_SECTION'
  | 'I2_CHILD_MISSING'
  | 'I2_CHILD_IS_SECTION'
  | 'I3_ORPHAN'
  | 'I3_MULTIPLE_PARENTS'
  | 'I4_DUPLICATE_ROOT'
  | 'I4_DUPLICATE_CHILD'
  | 'I5_KEY_MISMATCH'
  | 'I6_CHILDREN_ON_LEAF';

export type InvariantViolation = { code: InvariantCode; nodeId: string; message: string };

const ROOT = '#root';

/**
 * Structural invariants I1–I6 (SPEC §3.3). Pure; returns [] for a valid document.
 * Violations are reported in a deterministic order.
 */
export function checkInvariants(doc: PageDocument): InvariantViolation[] {
  const violations: InvariantViolation[] = [];
  const report = (code: InvariantCode, nodeId: string, message: string) =>
    violations.push({ code, nodeId, message });
  const parents = new Map<NodeId, Set<string>>();
  const addParent = (id: NodeId, parent: string) => {
    const set = parents.get(id) ?? new Set<string>();
    set.add(parent);
    parents.set(id, set);
  };

  const seenRoots = new Set<NodeId>();
  for (const id of doc.rootIds) {
    if (seenRoots.has(id))
      report('I4_DUPLICATE_ROOT', id, `"${id}" appears more than once at the root`);
    seenRoots.add(id);
    addParent(id, ROOT);
    const node = getNode(doc, id);
    if (!node) report('I1_ROOT_MISSING', id, `Root "${id}" does not exist`);
    else if (node.type !== 'section')
      report('I1_ROOT_NOT_SECTION', id, `Root "${id}" is a ${node.type}, not a section`);
  }

  for (const [key, node] of Object.entries(doc.nodes)) {
    if (node.type !== 'section') continue;
    const seenChildren = new Set<NodeId>();
    for (const childId of node.children) {
      if (seenChildren.has(childId))
        report('I4_DUPLICATE_CHILD', childId, `"${childId}" appears more than once in "${key}"`);
      seenChildren.add(childId);
      addParent(childId, key);
      const child = getNode(doc, childId);
      if (!child)
        report('I2_CHILD_MISSING', childId, `Child "${childId}" of "${key}" does not exist`);
      else if (child.type === 'section')
        report('I2_CHILD_IS_SECTION', childId, `Section "${childId}" is nested in "${key}"`);
    }
  }

  for (const [key, node] of Object.entries(doc.nodes)) {
    const parentCount = parents.get(key)?.size ?? 0;
    if (parentCount === 0) report('I3_ORPHAN', key, `"${key}" is not referenced by any parent`);
    if (parentCount > 1) report('I3_MULTIPLE_PARENTS', key, `"${key}" has ${parentCount} parents`);
    if (node.id !== key) report('I5_KEY_MISMATCH', key, `Key "${key}" holds node "${node.id}"`);
    if (node.type !== 'section' && Object.hasOwn(node, 'children'))
      report('I6_CHILDREN_ON_LEAF', key, `Leaf "${key}" must not have children`);
  }

  return violations;
}
