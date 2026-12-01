import { describe, expect, it } from 'vitest';
import { COMPONENT_TYPES } from '../components/types';
import { createNode } from '../model/factory';
import { registry } from '../registry';
import { propsToStyle } from './propsToStyle';

describe('propsToStyle', () => {
  it.each(COMPONENT_TYPES)('dispatches %s nodes to their definition toStyle', (type) => {
    const node = createNode(type, `${type}-1`);
    expect(propsToStyle(node)).toEqual(registry[type].toStyle(node.props as never));
  });

  it('includes image width and section layout declarations', () => {
    const image = createNode('image', 'i1');
    expect(propsToStyle(image)).toContainEqual(['width', '100%']);

    const section = createNode('section', 's1');
    expect(propsToStyle(section)).toContainEqual(['display', 'flex']);
    expect(propsToStyle(section)).toContainEqual(['flex-direction', 'column']);
  });
});
