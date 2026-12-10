import { describe, expect, it } from 'vitest';
import { createNode } from '@/core/model/factory';
import type { Node } from '@/core/model/schema';
import { imageDescription, nodeLabel, selectTargetName } from './nodeLabel';

const withProps = (type: 'heading' | 'text' | 'button' | 'image', props: object): Node => {
  const base = createNode(type, `${type}-1`);
  return { ...base, props: { ...base.props, ...props } } as Node;
};
const image = (props: { src?: string; alt?: string }) => withProps('image', props);

describe('nodeLabel (short labels: drag handles, announcements, inspector)', () => {
  it('names sections by position and leaves by type and content', () => {
    expect(nodeLabel(createNode('section', 's1'), 1)).toBe('Section 2');
    expect(nodeLabel(createNode('heading', 'h1'))).toBe('Heading: Heading');
  });

  it('shortens long content with an ellipsis', () => {
    expect(nodeLabel(withProps('heading', { text: 'x'.repeat(60) }))).toBe(
      `Heading: ${'x'.repeat(40)}…`,
    );
  });
});

/**
 * P10-D7 (WCAG 2.5.3 label in name, axe `label-content-name-mismatch`): a canvas select target
 * wraps the node's visible content, so its accessible name must contain that text in full.
 */
describe('selectTargetName contains the visible text (P10-D7)', () => {
  it('sections keep their position name', () => {
    expect(selectTargetName(createNode('section', 's1'), 0)).toBe('Section 1');
  });

  it('long headings, texts and button labels are not shortened', () => {
    const long = 'A heading that is considerably longer than forty characters in total';
    expect(selectTargetName(withProps('heading', { text: long }))).toBe(`Heading: ${long}`);
    expect(selectTargetName(withProps('text', { text: `${long}\nsecond  line` }))).toBe(
      `Text: ${long} second line`,
    );
    expect(selectTargetName(withProps('button', { label: long }))).toBe(`Button: ${long}`);
  });

  it('empty content is named "(empty)"', () => {
    expect(selectTargetName(withProps('heading', { text: '  ' }))).toBe('Heading: (empty)');
  });
});

describe('Image names match the visible placeholder text (P10-D7)', () => {
  it('no source and no alt text: "no image set", as the placeholder says', () => {
    expect(imageDescription({ src: '', alt: '' })).toBe('no image set');
    expect(selectTargetName(image({ src: '', alt: '  ' }))).toBe('Image: no image set');
    expect(nodeLabel(image({ src: '', alt: '' }))).toBe('Image: no image set');
  });

  it('an unsafe source counts as no image', () => {
    expect(selectTargetName(image({ src: 'javascript:alert(1)', alt: '' }))).toBe(
      'Image: no image set',
    );
  });

  it('a safe source without alt text: "no alt text" (shown if the image fails to load)', () => {
    expect(selectTargetName(image({ src: 'https://example.com/a.png', alt: '' }))).toBe(
      'Image: no alt text',
    );
  });

  it('alt text is used in full, with whitespace collapsed', () => {
    const alt = 'A long description of a photograph showing a mountain lake at sunrise';
    expect(imageDescription({ src: '', alt: `  ${alt} ` })).toBe(alt);
    expect(selectTargetName(image({ src: '', alt }))).toBe(`Image: ${alt}`);
    expect(nodeLabel(image({ src: '', alt }))).toBe(`Image: ${alt.slice(0, 40)}…`);
  });
});
