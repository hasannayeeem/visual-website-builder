/**
 * The base stylesheet shared by the editor canvas and the exported page (SPEC §10.3, approved
 * P7-D3). P8 must call this function rather than copy its rules; changing the rules is a SPEC
 * change.
 *
 * Every selector is wrapped whole in :where(), so it has zero specificity and inline component
 * styles and Ant Design classes always win. The one exception is the ::before/::after suffix:
 * CSS forbids pseudo-elements inside :where(), so it sits outside (specificity 0,0,1).
 */

/** A single lowercase class selector (e.g. `.aiwb-canvas`) or the `body` type selector. */
const SCOPE = /^(\.[a-z][a-z0-9-]*|body)$/;

const HEADINGS = ['h1', 'h2', 'h3', 'h4', 'h5', 'h6'] as const;

export function baseStylesheet(scope: string): string {
  if (!SCOPE.test(scope)) {
    // A fixed, internal argument: an invalid scope is a programmer error.
    throw new Error(`baseStylesheet: invalid scope ${JSON.stringify(scope)}`);
  }
  const within = (...elements: string[]) => elements.map((element) => `${scope} ${element}`);
  const self = `:where(${scope}, ${scope} *)`;
  const text = [...within(...HEADINGS), `${scope} p`];
  return [
    `${self} { box-sizing: border-box; }`,
    `${self}::before, ${self}::after { box-sizing: border-box; }`,
    `:where(${[...text, `${scope} figure`].join(', ')}) { margin: 0; }`,
    `:where(${scope} img) { max-width: 100%; height: auto; }`,
    // Headings and paragraphs only (not inherited from the scope), so editor chrome is untouched.
    `:where(${text.join(', ')}) { overflow-wrap: break-word; }`,
  ].join('\n');
}
