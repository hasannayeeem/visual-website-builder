import type { CSSProperties } from 'react';
import type { CssDeclarations } from '@/core/style/styleMapping';

const camelCase = (property: string): string =>
  property.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase());

/**
 * Canvas adapter for the single props → CSS mapping (SPEC §4.4). Values come only from
 * the core serializers, so canvas and export (P8) cannot drift apart.
 */
export function toReactStyle(declarations: CssDeclarations): CSSProperties {
  const style: Record<string, string> = {};
  for (const [property, value] of declarations) style[camelCase(property)] = value;
  return style as CSSProperties;
}
