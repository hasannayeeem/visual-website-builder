import type { SerializeContext } from '../components/types';
import type { Node, PageDocument } from '../model/schema';
import { registry } from '../registry';
import { propsToStyle } from '../style/propsToStyle';
import type { CssDeclarations } from '../style/styleMapping';
import { baseStylesheet } from './baseStylesheet';
import { escapeAttr, escapeText } from './escape';
import { BUTTON_BASE_CSS, PAGE_DEFAULTS } from './pageDefaults';

/** Registry dispatch; the switch keeps each node paired with its own definition's types. */
function nodeHtml(node: Node, ctx: SerializeContext): string {
  switch (node.type) {
    case 'heading':
      return registry.heading.toHtml(node, ctx);
    case 'text':
      return registry.text.toHtml(node, ctx);
    case 'image':
      return registry.image.toHtml(node, ctx);
    case 'button':
      return registry.button.toHtml(node, ctx);
    case 'section':
      return registry.section.toHtml(node, ctx);
  }
}

/** Values come only from the cssValues serializers and fixed constants (SPEC §11.3). */
const rule = (selector: string, declarations: CssDeclarations): string =>
  `${selector} { ${declarations.map(([property, value]) => `${property}: ${value};`).join(' ')} }`;

const nodeDeclarations = (node: Node): CssDeclarations =>
  node.type === 'button' ? [...BUTTON_BASE_CSS, ...propsToStyle(node)] : propsToStyle(node);

/**
 * The page as one standalone HTML file (SPEC §11; ADR-007). Pure and deterministic: the same
 * document always gives byte-identical output (P8-D5, P8-D7).
 *
 * Class names are generated (`c1`, `c2`, … in pre-order) and never come from user text or node
 * IDs. A node whose output is empty (an image with an unsafe or empty `src`) gets no class and no
 * rule, so the numbering stays contiguous.
 */
export function serializeHtml(doc: PageDocument): string {
  const rules: string[] = [];
  const nextClass = (): string => `c${rules.length + 1}`;

  const leaf = (node: Node): string => {
    const className = nextClass();
    const html = nodeHtml(node, { className, childrenHtml: '' });
    if (html !== '') rules.push(rule(`.${className}`, nodeDeclarations(node)));
    return html;
  };

  const sections = doc.rootIds.flatMap((id) => {
    const section = doc.nodes[id];
    if (section?.type !== 'section') return [];
    const className = nextClass();
    rules.push(rule(`.${className}`, nodeDeclarations(section)));
    const children = section.children.flatMap((childId) => {
      const child = doc.nodes[childId];
      const html = child ? leaf(child) : '';
      return html === '' ? [] : [`      ${html}`];
    });
    const childrenHtml = children.length === 0 ? '' : `\n${children.join('\n')}\n    `;
    return [`    ${nodeHtml(section, { className, childrenHtml })}`];
  });

  const css = [...baseStylesheet('body').split('\n'), rule('body', PAGE_DEFAULTS), ...rules];
  const main =
    sections.length === 0 ? '  <main></main>' : `  <main>\n${sections.join('\n')}\n  </main>`;
  const { lang, title, description } = doc.page;

  return [
    '<!doctype html>',
    `<html lang="${escapeAttr(lang)}">`,
    '<head>',
    '  <meta charset="utf-8">',
    '  <meta name="viewport" content="width=device-width, initial-scale=1">',
    `  <title>${escapeText(title)}</title>`,
    `  <meta name="description" content="${escapeAttr(description)}">`,
    '  <style>',
    ...css.map((line) => `    ${line}`),
    '  </style>',
    '</head>',
    '<body>',
    main,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
