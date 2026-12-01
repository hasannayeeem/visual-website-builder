import { isLeafType, type ComponentType } from '../components/types';
import type { IdGenerator } from '../ids';
import { err, ok, type Result } from '../result';
import { deepEqual } from './equality';
import { toValidationIssues, type OperationError, type ValidationIssue } from './errors';
import { createNode, createSectionNode } from './factory';
import { canPlace, type Placement } from './placement';
import { getNode, locate, type Location } from './queries';
import {
  NodeIdSchema,
  NodeSchema,
  PageSettingsSchema,
  type Node,
  type NodeId,
  type PageDocument,
} from './schema';

/**
 * Pure document operations (SPEC §3.4). Inputs are never mutated; unchanged parts keep
 * their identity (structural sharing); a no-op returns the same document reference.
 */

export type OperationResult<T = PageDocument> = Result<T, OperationError>;
export type Created = { document: PageDocument; nodeId: NodeId };
export type PropsPatch = Readonly<Record<string, unknown>>;

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

const notFound = (nodeId: string): OperationError => ({
  code: 'NODE_NOT_FOUND',
  nodeId,
  message: `Node "${nodeId}" does not exist`,
});

const invalidPlacement = (type: ComponentType, placement: Placement): OperationError => ({
  code: 'INVALID_PLACEMENT',
  message: `A ${type} cannot be placed at ${placement.parentId ?? 'root'}[${placement.index}]`,
});

/** Draws a fresh ID; a duplicate or malformed ID is a programmer error, so it throws. */
function newId(
  doc: PageDocument,
  ids: IdGenerator,
  taken: ReadonlySet<string> = new Set(),
): NodeId {
  const id = ids.next();
  if (!NodeIdSchema.safeParse(id).success)
    throw new Error(`ID generator returned an invalid ID: "${id}"`);
  if (getNode(doc, id) || taken.has(id))
    throw new Error(`ID generator returned a duplicate ID: "${id}"`);
  return id;
}

const insertAt = <T>(list: readonly T[], index: number, item: T): T[] => [
  ...list.slice(0, index),
  item,
  ...list.slice(index),
];

const removeAt = <T>(list: readonly T[], index: number): T[] => [
  ...list.slice(0, index),
  ...list.slice(index + 1),
];

/** Replaces the reference list at a parent (root or section). Assumes the parent is valid. */
function withList(
  doc: PageDocument,
  parentId: NodeId | null,
  update: (list: readonly NodeId[]) => NodeId[],
): PageDocument {
  if (parentId === null) return { ...doc, rootIds: update(doc.rootIds) };
  const parent = getNode(doc, parentId);
  if (parent?.type !== 'section') throw new Error(`Parent "${parentId}" is not a section`);
  return {
    ...doc,
    nodes: { ...doc.nodes, [parentId]: { ...parent, children: update(parent.children) } },
  };
}

const insertReference = (doc: PageDocument, placement: Placement, id: NodeId): PageDocument =>
  withList(doc, placement.parentId, (list) => insertAt(list, placement.index, id));

const removeReference = (doc: PageDocument, location: Location): PageDocument =>
  withList(doc, location.parentId, (list) => removeAt(list, location.index));

const withNodes = (doc: PageDocument, added: readonly Node[]): PageDocument => ({
  ...doc,
  nodes: { ...doc.nodes, ...Object.fromEntries(added.map((node) => [node.id, node])) },
});

/** Looks up a node that is both present and referenced by a parent. */
function findPlaced(doc: PageDocument, id: NodeId): { node: Node; location: Location } | undefined {
  const node = getNode(doc, id);
  const location = node && locate(doc, id);
  return node && location ? { node, location } : undefined;
}

const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

const isPlainObject = (value: unknown): value is Record<string, unknown> => {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
};

/**
 * Deep-merges a patch into a base value. Plain objects merge recursively, other values
 * replace, and `undefined` deletes the key. Prototype-sensitive keys are rejected.
 */
function mergePatch(
  base: unknown,
  patch: Record<string, unknown>,
  path = '',
): Result<Record<string, unknown>, ValidationIssue> {
  const merged: Record<string, unknown> = isPlainObject(base) ? { ...base } : {};
  for (const key of Object.keys(patch)) {
    const keyPath = path ? `${path}.${key}` : key;
    if (FORBIDDEN_KEYS.has(key)) return err({ path: keyPath, message: 'Forbidden key' });
    const value = patch[key];
    if (value === undefined) {
      delete merged[key];
    } else if (isPlainObject(value)) {
      const nested = mergePatch(merged[key], value, keyPath);
      if (!nested.ok) return nested;
      merged[key] = nested.value;
    } else {
      merged[key] = value;
    }
  }
  return ok(merged);
}

// ---------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------

/**
 * Adds a node with default props. A leaf at the root is allowed only in a document with
 * no Sections: a Section and the leaf are then created atomically and the leaf's ID is
 * returned (decision D4, SPEC §3.4 / E4).
 */
export function addNode(
  doc: PageDocument,
  type: ComponentType,
  placement: Placement,
  ids: IdGenerator,
): OperationResult<Created> {
  if (isLeafType(type) && placement.parentId === null) {
    if (doc.rootIds.length !== 0 || placement.index !== 0)
      return err(invalidPlacement(type, placement));
    const sectionId = newId(doc, ids);
    const leafId = newId(doc, ids, new Set([sectionId]));
    const document = withNodes(insertReference(doc, placement, sectionId), [
      createSectionNode(sectionId, [leafId]),
      createNode(type, leafId),
    ]);
    return ok({ document, nodeId: leafId });
  }

  if (!canPlace(doc, type, placement)) return err(invalidPlacement(type, placement));
  const id = newId(doc, ids);
  const document = insertReference(withNodes(doc, [createNode(type, id)]), placement, id);
  return ok({ document, nodeId: id });
}

/** Removes a node; removing a Section also removes its children (SPEC §3.4). */
export function removeNode(doc: PageDocument, id: NodeId): OperationResult {
  const placed = findPlaced(doc, id);
  if (!placed) return err(notFound(id));

  const removed = new Set<NodeId>([
    id,
    ...(placed.node.type === 'section' ? placed.node.children : []),
  ]);
  const detached = removeReference(doc, placed.location);
  return ok({
    ...detached,
    nodes: Object.fromEntries(Object.entries(detached.nodes).filter(([key]) => !removed.has(key))),
  });
}

/** Deep-copies a node (and a Section's children) with new IDs, directly after the original. */
export function duplicateNode(
  doc: PageDocument,
  id: NodeId,
  ids: IdGenerator,
): OperationResult<Created> {
  const placed = findPlaced(doc, id);
  if (!placed) return err(notFound(id));
  const { node, location } = placed;
  const taken = new Set<NodeId>();
  const draw = (): NodeId => {
    const nextId = newId(doc, ids, taken);
    taken.add(nextId);
    return nextId;
  };

  const copies: Node[] = [];
  let copyId: NodeId;
  if (node.type === 'section') {
    const childCopies = node.children.flatMap((childId) => {
      const child = getNode(doc, childId);
      return child ? [{ ...structuredClone(child), id: draw() }] : [];
    });
    copyId = draw();
    copies.push(
      { ...structuredClone(node), id: copyId, children: childCopies.map((c) => c.id) },
      ...childCopies,
    );
  } else {
    copyId = draw();
    copies.push({ ...structuredClone(node), id: copyId });
  }

  const target: Placement = { parentId: location.parentId, index: location.index + 1 };
  return ok({ document: insertReference(withNodes(doc, copies), target, copyId), nodeId: copyId });
}

/**
 * Moves a node. `placement.index` refers to the target list after the node is removed
 * from its current position. A move to the current position returns the same reference.
 */
export function moveNode(doc: PageDocument, id: NodeId, placement: Placement): OperationResult {
  const placed = findPlaced(doc, id);
  if (!placed) return err(notFound(id));
  const { node, location } = placed;

  if (placement.parentId === location.parentId && placement.index === location.index)
    return ok(doc);

  const detached = removeReference(doc, location);
  if (!canPlace(detached, node.type, placement)) return err(invalidPlacement(node.type, placement));
  return ok(insertReference(detached, placement, id));
}

/** Deep-merges a patch into a node's props and validates the result (SPEC §3.4). */
export function updateNodeProps(doc: PageDocument, id: NodeId, patch: PropsPatch): OperationResult {
  const node = getNode(doc, id);
  if (!node) return err(notFound(id));

  const invalid = (issues: ValidationIssue[]): OperationResult =>
    err({ code: 'INVALID_PROPS', nodeId: id, message: `Invalid properties for "${id}"`, issues });

  if (!isPlainObject(patch)) return invalid([{ path: '', message: 'Patch must be an object' }]);
  const merged = mergePatch(node.props, patch);
  if (!merged.ok) return invalid([merged.error]);
  if (deepEqual(merged.value, node.props)) return ok(doc);

  const parsed = NodeSchema.safeParse({ ...node, props: merged.value });
  if (!parsed.success) {
    // Report paths relative to props, e.g. `style.color`.
    return invalid(
      toValidationIssues(parsed.error).map((issue) => ({
        ...issue,
        path: issue.path.replace(/^props\.?/, ''),
      })),
    );
  }
  return ok({ ...doc, nodes: { ...doc.nodes, [id]: parsed.data } });
}

/** Merges a patch into the page settings and validates the result. */
export function updatePageSettings(doc: PageDocument, patch: PropsPatch): OperationResult {
  const invalid = (issues: ValidationIssue[]): OperationResult =>
    err({ code: 'INVALID_PAGE_SETTINGS', message: 'Invalid page settings', issues });

  if (!isPlainObject(patch)) return invalid([{ path: '', message: 'Patch must be an object' }]);
  const merged = mergePatch(doc.page, patch);
  if (!merged.ok) return invalid([merged.error]);
  if (deepEqual(merged.value, doc.page)) return ok(doc);

  const parsed = PageSettingsSchema.safeParse(merged.value);
  if (!parsed.success) return invalid(toValidationIssues(parsed.error));
  return ok({ ...doc, page: parsed.data });
}
