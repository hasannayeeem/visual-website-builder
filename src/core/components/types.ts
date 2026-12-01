import type { z } from 'zod';
import type { LengthSpecName } from '../style/cssValues';
import type { CssDeclarations } from '../style/styleMapping';

export const COMPONENT_TYPES = ['heading', 'text', 'image', 'button', 'section'] as const;
export type ComponentType = (typeof COMPONENT_TYPES)[number];
export type LeafType = Exclude<ComponentType, 'section'>;

export const isLeafType = (type: ComponentType): type is LeafType => type !== 'section';

/** Property-panel groups (SPEC §4.3). */
export type PropertyGroup = 'content' | 'typography' | 'color' | 'spacing' | 'alignment';

export type SelectOption = { readonly value: string | number; readonly label: string };

type FieldBase = {
  /** Dot path into the component's props, e.g. `style.fontSize`. */
  readonly key: string;
  readonly label: string;
  readonly group: PropertyGroup;
  /** Optional fields may be cleared (patched to `undefined`). */
  readonly optional?: boolean;
};

/** Pure metadata that drives the properties panel; no JSX or icons (SPEC §4.1, ADR-003). */
export type PropertyField =
  | (FieldBase & { readonly kind: 'text' | 'textarea' | 'url'; readonly maxLength: number })
  | (FieldBase & { readonly kind: 'select'; readonly options: readonly SelectOption[] })
  | (FieldBase & {
      readonly kind: 'number';
      readonly min: number;
      readonly max: number;
      readonly step: number;
    })
  | (FieldBase & { readonly kind: 'length'; readonly spec: LengthSpecName })
  | (FieldBase & { readonly kind: 'spacing'; readonly spec: 'spacing' })
  | (FieldBase & { readonly kind: 'color' | 'boolean' });

/**
 * Framework-independent component definition (SPEC §4.1).
 * `toHtml` is added in P8 together with its implementation (decision D1).
 */
export interface ComponentDefinition<T extends ComponentType, P> {
  readonly type: T;
  readonly label: string;
  readonly isContainer: boolean;
  readonly propsSchema: z.ZodType<P>;
  createDefaultProps(): P;
  readonly fields: readonly PropertyField[];
  toStyle(props: P): CssDeclarations;
}
