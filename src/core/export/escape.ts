/**
 * Context-specific HTML escaping for the exporter (SPEC §11.4).
 *
 * Not idempotent: escaping `&amp;` again gives `&amp;amp;`. The serializer therefore escapes
 * every raw user value exactly once, where it is written into the output.
 */

/** Text content (including `<title>`, which is RCDATA): `&`, `<`, `>`. */
export function escapeText(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** A double-quoted attribute value: `&`, `<`, `>`, `"`, `'`. */
export function escapeAttr(value: string): string {
  return escapeText(value).replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
