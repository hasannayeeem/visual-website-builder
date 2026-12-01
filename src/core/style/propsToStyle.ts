import type { Node } from '../model/schema';
import { registry } from '../registry';
import type { CssDeclarations } from './styleMapping';

/** Node → CSS declarations via its registry definition (SPEC §4.4). */
export function propsToStyle(node: Node): CssDeclarations {
  switch (node.type) {
    case 'heading':
      return registry.heading.toStyle(node.props);
    case 'text':
      return registry.text.toStyle(node.props);
    case 'image':
      return registry.image.toStyle(node.props);
    case 'button':
      return registry.button.toStyle(node.props);
    case 'section':
      return registry.section.toStyle(node.props);
  }
}
