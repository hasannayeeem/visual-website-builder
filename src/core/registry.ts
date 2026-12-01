import { buttonDefinition } from './components/button/definition';
import { headingDefinition } from './components/heading/definition';
import { imageDefinition } from './components/image/definition';
import { sectionDefinition } from './components/section/definition';
import { textDefinition } from './components/text/definition';
import type { ComponentDefinition, ComponentType } from './components/types';
import type { PropsByType } from './model/schema';

export type Registry = {
  readonly [K in ComponentType]: ComponentDefinition<K, PropsByType[K]>;
};

/** Exhaustive component registry (SPEC §4.1): a missing type is a compile error. */
export const registry: Registry = {
  heading: headingDefinition,
  text: textDefinition,
  image: imageDefinition,
  button: buttonDefinition,
  section: sectionDefinition,
};
