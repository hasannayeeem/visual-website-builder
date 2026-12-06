import { z } from 'zod';
import { ButtonPropsSchema, type ButtonProps } from '../components/button/definition';
import { HeadingPropsSchema, type HeadingProps } from '../components/heading/definition';
import { ImagePropsSchema, type ImageProps } from '../components/image/definition';
import { SectionPropsSchema, type SectionProps } from '../components/section/definition';
import { TextPropsSchema, type TextProps } from '../components/text/definition';
import type { ComponentType } from '../components/types';
import { TEXT_LIMITS } from './limits';

/**
 * Document schema, version 1 (SPEC §3.1). Zod is the single source of truth (ADR-006):
 * all document types below are inferred from these schemas.
 */

/** UUIDs and test IDs; restricted charset keeps IDs safe as keys and attribute values. */
export const NODE_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;
/** Object.prototype-sensitive names are never valid IDs (defense against prototype pollution). */
export const RESERVED_NODE_IDS: ReadonlySet<string> = new Set([
  '__proto__',
  'constructor',
  'prototype',
]);
export const NodeIdSchema = z
  .string()
  .regex(NODE_ID_PATTERN, 'Invalid node ID')
  .refine((id) => !RESERVED_NODE_IDS.has(id), 'Reserved node ID');
export type NodeId = z.infer<typeof NodeIdSchema>;

export const HeadingNodeSchema = z.strictObject({
  id: NodeIdSchema,
  type: z.literal('heading'),
  props: HeadingPropsSchema,
});
export const TextNodeSchema = z.strictObject({
  id: NodeIdSchema,
  type: z.literal('text'),
  props: TextPropsSchema,
});
export const ImageNodeSchema = z.strictObject({
  id: NodeIdSchema,
  type: z.literal('image'),
  props: ImagePropsSchema,
});
export const ButtonNodeSchema = z.strictObject({
  id: NodeIdSchema,
  type: z.literal('button'),
  props: ButtonPropsSchema,
});
export const SectionNodeSchema = z.strictObject({
  id: NodeIdSchema,
  type: z.literal('section'),
  props: SectionPropsSchema,
  children: z.array(NodeIdSchema),
});

export const NodeSchema = z.discriminatedUnion('type', [
  HeadingNodeSchema,
  TextNodeSchema,
  ImageNodeSchema,
  ButtonNodeSchema,
  SectionNodeSchema,
]);

export type HeadingNode = z.infer<typeof HeadingNodeSchema>;
export type TextNode = z.infer<typeof TextNodeSchema>;
export type ImageNode = z.infer<typeof ImageNodeSchema>;
export type ButtonNode = z.infer<typeof ButtonNodeSchema>;
export type SectionNode = z.infer<typeof SectionNodeSchema>;
export type Node = z.infer<typeof NodeSchema>;
export type LeafNode = Exclude<Node, SectionNode>;

export type PropsByType = {
  heading: HeadingProps;
  text: TextProps;
  image: ImageProps;
  button: ButtonProps;
  section: SectionProps;
};
export type NodeOfType<T extends ComponentType> = Extract<Node, { type: T }>;

/** Simplified BCP 47: primary language (2–3 letters) plus optional subtags. */
export const LANG_PATTERN = /^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/;

export const PageSettingsSchema = z.strictObject({
  title: z.string().max(TEXT_LIMITS.pageTitle),
  description: z.string().max(TEXT_LIMITS.pageDescription),
  lang: z.string().regex(LANG_PATTERN, 'Invalid language tag'),
});
export type PageSettings = z.infer<typeof PageSettingsSchema>;

/** Normalized document (ADR-001). Structural invariants are checked separately (§3.3). */
export const PageDocumentSchema = z.strictObject({
  page: PageSettingsSchema,
  rootIds: z.array(NodeIdSchema),
  nodes: z.record(NodeIdSchema, NodeSchema),
});
export type PageDocument = z.infer<typeof PageDocumentSchema>;
