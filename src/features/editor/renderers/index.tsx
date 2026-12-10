'use client';

import { memo, useState, type ComponentType as ReactComponentType, type ReactNode } from 'react';
import type { ComponentType } from '@/core/components/types';
import { BUTTON_BASE_CSS } from '@/core/export/pageDefaults';
import { safeUrl } from '@/core/export/url';
import type { NodeOfType } from '@/core/model/schema';
import { propsToStyle } from '@/core/style/propsToStyle';
import { imageDescription } from '../canvas/nodeLabel';
import { toReactStyle } from '../canvas/styleAdapter';

/**
 * Content renderers (SPEC §4.2): content markup only, no editor chrome (§4.5) and no
 * interactive elements in edit mode. Memoized on node identity.
 */
export type RendererProps<T extends ComponentType> = { node: NodeOfType<T>; children?: ReactNode };

const HeadingRenderer = memo(function HeadingRenderer({ node }: RendererProps<'heading'>) {
  const Tag = `h${node.props.level}` as const;
  return <Tag style={toReactStyle(propsToStyle(node))}>{node.props.text}</Tag>;
});

const TextRenderer = memo(function TextRenderer({ node }: RendererProps<'text'>) {
  // Newlines become <br> elements; text is never interpreted as HTML (same rule as P8 export).
  const lines = node.props.text.split('\n');
  return (
    <p style={toReactStyle(propsToStyle(node))}>
      {lines.map((line, index) => (
        <span key={index}>
          {index > 0 && <br />}
          {line}
        </span>
      ))}
    </p>
  );
});

const ImageRenderer = memo(function ImageRenderer({ node }: RendererProps<'image'>) {
  const { alt, decorative } = node.props;
  const src = safeUrl(node.props.src, 'image');
  const style = toReactStyle(propsToStyle(node));
  // SPEC §13 E10 (P10-D9): a safe URL that fails to load shows the placeholder too. The failure
  // is remembered per URL and forgotten when the URL changes (adjusting state during render), so
  // a new or corrected URL is always tried. The <img> is keyed by its URL, so an error event
  // from a previous URL comes from a removed element and cannot reach the new one.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [shownSrc, setShownSrc] = useState(src);
  if (shownSrc !== src) {
    setShownSrc(src);
    setFailedSrc(null);
  }
  if (src === null || failedSrc === src) {
    const description = imageDescription(node.props);
    return (
      <div
        role="img"
        aria-label={`Image placeholder: ${description}`}
        style={{
          ...style,
          minHeight: 80,
          display: 'grid',
          placeItems: 'center',
          background: '#f5f5f5',
          color: '#595959',
          border: '1px dashed #bfbfbf',
        }}
      >
        Image: {description}
      </div>
    );
  }
  // next/image needs known remote hosts; user-supplied URLs (validated by safeUrl) need a plain <img>.
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      key={src}
      src={src}
      alt={decorative ? '' : alt}
      style={style}
      onError={() => setFailedSrc(src)}
    />
  );
});

const ButtonRenderer = memo(function ButtonRenderer({ node }: RendererProps<'button'>) {
  // Visual only in edit mode: no href, so clicking selects instead of navigating. The shared base
  // declarations come first, as in the export, so the Button's own color wins (P8-D3).
  return (
    <span style={toReactStyle([...BUTTON_BASE_CSS, ...propsToStyle(node)])}>
      {node.props.label}
    </span>
  );
});

const SectionRenderer = memo(function SectionRenderer({
  node,
  children,
}: RendererProps<'section'>) {
  return <section style={toReactStyle(propsToStyle(node))}>{children}</section>;
});

/** Exhaustive: a missing component type is a compile error (SPEC §4.2). */
export const renderers: { [K in ComponentType]: ReactComponentType<RendererProps<K>> } = {
  heading: HeadingRenderer,
  text: TextRenderer,
  image: ImageRenderer,
  button: ButtonRenderer,
  section: SectionRenderer,
};
