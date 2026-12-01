import type { BoxStyle, Length, Spacing, TextStyle } from '../model/primitives';
import {
  serializeAlignItems,
  serializeColor,
  serializeDirection,
  serializeFontFamily,
  serializeFontWeight,
  serializeJustifyContent,
  serializeLength,
  serializeLineHeight,
  serializeTextAlign,
  type AlignItems,
  type Direction,
  type JustifyContent,
} from './cssValues';

/**
 * The only place props become CSS (SPEC §4.4). Every value passes through a
 * cssValues serializer; a declaration whose value fails re-validation is dropped.
 */
export type CssDeclaration = readonly [property: string, value: string];
export type CssDeclarations = readonly CssDeclaration[];

type Builder = { add(property: string, value: string | null): Builder; build(): CssDeclarations };

const declarations = (): Builder => {
  const out: CssDeclaration[] = [];
  const builder: Builder = {
    add(property, value) {
      if (value !== null) out.push([property, value]);
      return builder;
    },
    build: () => out,
  };
  return builder;
};

export function spacingToCss(spacing: Spacing): string | null {
  const parts = [spacing.top, spacing.right, spacing.bottom, spacing.left].map((side) =>
    serializeLength(side, 'spacing'),
  );
  return parts.every((part) => part !== null) ? parts.join(' ') : null;
}

export function textStyleToCss(style: TextStyle): CssDeclarations {
  return declarations()
    .add(
      'font-family',
      style.fontFamily === undefined ? null : serializeFontFamily(style.fontFamily),
    )
    .add(
      'font-size',
      style.fontSize === undefined ? null : serializeLength(style.fontSize, 'fontSize'),
    )
    .add(
      'font-weight',
      style.fontWeight === undefined ? null : serializeFontWeight(style.fontWeight),
    )
    .add(
      'line-height',
      style.lineHeight === undefined ? null : serializeLineHeight(style.lineHeight),
    )
    .add('text-align', style.textAlign === undefined ? null : serializeTextAlign(style.textAlign))
    .add('color', style.color === undefined ? null : serializeColor(style.color))
    .add(
      'background-color',
      style.backgroundColor === undefined ? null : serializeColor(style.backgroundColor),
    )
    .add('padding', spacingToCss(style.padding))
    .add('margin', spacingToCss(style.margin))
    .build();
}

export function boxStyleToCss(style: BoxStyle): CssDeclarations {
  return declarations()
    .add(
      'background-color',
      style.backgroundColor === undefined ? null : serializeColor(style.backgroundColor),
    )
    .add('padding', spacingToCss(style.padding))
    .add('margin', spacingToCss(style.margin))
    .build();
}

export type SectionLayout = {
  direction: Direction;
  gap: Length;
  alignItems: AlignItems;
  justifyContent: JustifyContent;
};

export function sectionLayoutToCss(layout: SectionLayout): CssDeclarations {
  return (
    declarations()
      .add('display', 'flex')
      .add('flex-direction', serializeDirection(layout.direction))
      // Row sections wrap so the preview reflows without media queries (SPEC §10.4).
      .add('flex-wrap', layout.direction === 'row' ? 'wrap' : null)
      .add('gap', serializeLength(layout.gap, 'gap'))
      .add('align-items', serializeAlignItems(layout.alignItems))
      .add('justify-content', serializeJustifyContent(layout.justifyContent))
      .build()
  );
}

export function imageWidthToCss(width: Length): CssDeclarations {
  return declarations().add('width', serializeLength(width, 'imageWidth')).build();
}
