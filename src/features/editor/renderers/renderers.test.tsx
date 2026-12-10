import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { createNode } from '@/core/model/factory';
import type { NodeOfType } from '@/core/model/schema';
import { COMPONENT_TYPES } from '@/core/components/types';
import { renderers } from './index';

const node = <T extends Parameters<typeof createNode>[0]>(type: T, props: object = {}) => {
  const base = createNode(type, `${type}-1`) as NodeOfType<T>;
  return { ...base, props: { ...base.props, ...props } } as NodeOfType<T>;
};

describe('renderers (SPEC §4.2, non-interactive canvas content)', () => {
  it('has exactly one renderer per component type', () => {
    expect(Object.keys(renderers).sort()).toEqual([...COMPONENT_TYPES].sort());
  });

  it('renders a heading at its level with its styles', () => {
    const Heading = renderers.heading;
    render(
      <Heading
        node={node('heading', {
          text: 'Welcome',
          level: 3,
          style: {
            color: '#123456',
            padding: node('heading').props.style.padding,
            margin: node('heading').props.style.margin,
          },
        })}
      />,
    );
    const heading = screen.getByRole('heading', { level: 3, name: 'Welcome' });
    expect(heading).toHaveStyle({ color: '#123456' });
  });

  it('renders text newlines as line breaks, never as HTML', () => {
    const Text = renderers.text;
    const { container } = render(<Text node={node('text', { text: 'one\ntwo <b>x</b>' })} />);
    const paragraph = container.querySelector('p');
    expect(paragraph?.querySelectorAll('br')).toHaveLength(1);
    expect(paragraph?.querySelector('b')).toBeNull();
    expect(paragraph?.textContent).toBe('onetwo <b>x</b>'); // <br> adds no text
  });

  it('renders a button as a non-interactive label (no link, no button role)', () => {
    const Button = renderers.button;
    render(<Button node={node('button', { label: 'Buy', href: 'https://example.com' })} />);
    expect(screen.getByText('Buy')).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('styles a button with BUTTON_BASE_CSS first, then its own declarations (P8-D3)', () => {
    const Button = renderers.button;
    const { rerender } = render(<Button node={node('button', { label: 'Buy' })} />);
    const label = screen.getByText('Buy');
    expect(label).toHaveStyle({ display: 'inline-block', textDecoration: 'none' });
    expect(label.style.color).toBe('rgb(255, 255, 255)'); // the default white wins over inherit
    // P8 Button parity fix (P8 review N3): never stretched by its flex container.
    expect(label.style.width).toBe('fit-content');
    expect(label.style.height).toBe('fit-content');
    const base = node('button').props.style;
    rerender(
      <Button
        node={node('button', {
          label: 'Buy',
          style: { padding: base.padding, margin: base.margin },
        })}
      />,
    );
    expect(screen.getByText('Buy').style.color).toBe('inherit'); // no color of its own
  });

  it('renders an image only for a safe URL (single safeUrl implementation, P5-D1)', () => {
    const ImageContent = renderers.image;
    const { rerender } = render(
      <ImageContent node={node('image', { src: 'https://example.com/a.png', alt: 'A cat' })} />,
    );
    expect(screen.getByRole('img', { name: 'A cat' })).toHaveAttribute(
      'src',
      'https://example.com/a.png',
    );

    rerender(<ImageContent node={node('image', { src: 'javascript:alert(1)', alt: 'A cat' })} />);
    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByRole('img', { name: 'Image placeholder: A cat' })).toBeInTheDocument();

    rerender(<ImageContent node={node('image', { src: '', alt: '' })} />);
    expect(
      screen.getByRole('img', { name: 'Image placeholder: no image set' }),
    ).toBeInTheDocument();
  });

  describe('a safe image URL that fails to load (SPEC §13 E10, P10-D9)', () => {
    const A = 'https://example.com/missing.png';
    const B = 'https://example.com/other.png';

    it('shows the placeholder with the alt text instead of a broken image', () => {
      const ImageContent = renderers.image;
      render(<ImageContent node={node('image', { src: A, alt: 'A cat' })} />);
      const img = document.querySelector('img');
      expect(img).toHaveAttribute('src', A);
      act(() => {
        fireEvent.error(img!);
      });
      expect(document.querySelector('img')).toBeNull();
      expect(screen.getByRole('img', { name: 'Image placeholder: A cat' })).toBeInTheDocument();
      expect(screen.getByText('Image: A cat')).toBeInTheDocument();
    });

    it('recovers when the src changes to another URL, and again when it changes back', () => {
      const ImageContent = renderers.image;
      const { rerender } = render(<ImageContent node={node('image', { src: A, alt: 'A cat' })} />);
      act(() => {
        fireEvent.error(document.querySelector('img')!);
      });
      rerender(<ImageContent node={node('image', { src: B, alt: 'A cat' })} />);
      expect(document.querySelector('img')).toHaveAttribute('src', B);
      rerender(<ImageContent node={node('image', { src: A, alt: 'A cat' })} />);
      expect(document.querySelector('img')).toHaveAttribute('src', A); // retried, not remembered
    });

    it('a late error event from the previous URL cannot affect the new image', () => {
      const ImageContent = renderers.image;
      const { rerender } = render(<ImageContent node={node('image', { src: A, alt: 'A cat' })} />);
      const previous = document.querySelector('img')!;
      rerender(<ImageContent node={node('image', { src: B, alt: 'A cat' })} />);
      act(() => {
        fireEvent.error(previous); // stale: the old element's load failed after the change
      });
      expect(document.querySelector('img')).toHaveAttribute('src', B);
      expect(screen.queryByRole('img', { name: /placeholder/ })).toBeNull();
    });
  });

  it('renders decorative images with empty alt text', () => {
    const ImageContent = renderers.image;
    const { container } = render(
      <ImageContent node={node('image', { src: '/a.png', alt: 'ignored', decorative: true })} />,
    );
    expect(container.querySelector('img')).toHaveAttribute('alt', '');
  });

  it('renders a section with its children and layout styles', () => {
    const Section = renderers.section;
    const { container } = render(
      <Section node={node('section', { direction: 'row' })}>
        <span>child</span>
      </Section>,
    );
    const section = container.querySelector('section');
    expect(section).toHaveStyle({ display: 'flex', flexDirection: 'row' });
    expect(section).toHaveTextContent('child');
  });
});
