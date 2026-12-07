import { FONT_STACKS } from '../style/cssValues';
import type { CssDeclarations } from '../style/styleMapping';

/**
 * The page's default text styles (SPEC §10.2, §11.2; approved P8-D2). The canvas frame applies
 * them inline and the export applies them to `body`, so both share one source. The values are
 * what the canvas inherited from the editor before P8 (14px, normal line height, rgba(0,0,0,0.88),
 * white), with the font taken from the `system` stack.
 */
export const PAGE_DEFAULTS: CssDeclarations = [
  ['margin', '0'],
  ['background-color', '#ffffff'],
  ['color', '#000000e0'],
  ['font-family', FONT_STACKS.system],
  ['font-size', '14px'],
  ['line-height', 'normal'],
];

/**
 * Placed before a Button's own declarations (approved P8-D3), so its color still wins. The
 * export's <a> also loses link blue and underline.
 *
 * In preview and export the Button is itself a flex item of its Section, and `align-items:
 * stretch` would stretch it to the Section's full cross size. In edit mode a NodeFrame wrapper is
 * the flex item instead, so the Button keeps its intrinsic size. `fit-content` on both axes makes
 * the cross size non-`auto`, so it is never stretched; `center` and `end` still position it.
 */
export const BUTTON_BASE_CSS: CssDeclarations = [
  ['display', 'inline-block'],
  ['width', 'fit-content'],
  ['height', 'fit-content'],
  ['text-decoration', 'none'],
  ['color', 'inherit'],
];
