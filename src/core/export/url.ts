/**
 * URL policy (SPEC §11.5). The single implementation (approved P5-D1): used by the canvas,
 * the URL-field warnings and the P8 HTML exporter. Returns the trimmed URL when it is
 * safe, otherwise null.
 */

export const MAX_URL_LENGTH = 2048;

export type UrlKind = 'link' | 'image';

const ALLOWED_PROTOCOLS: Readonly<Record<UrlKind, ReadonlySet<string>>> = {
  link: new Set(['http:', 'https:', 'mailto:', 'tel:']),
  image: new Set(['http:', 'https:']),
};

const RELATIVE_PREFIXES: Readonly<Record<UrlKind, readonly string[]>> = {
  link: ['#', '/', './', '../', '?'],
  image: ['/', './', '../'],
};

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

/**
 * Protocol-relative URLs (`//host`) take the page's scheme and point at another host.
 * Browsers normalise `\` to `/` for http(s) URLs, so `/\host` and `\\host` are the same
 * protocol-relative form and are rejected with it.
 */
const PROTOCOL_RELATIVE = /^[/\\]{2}/;

export function safeUrl(input: string, kind: UrlKind): string | null {
  // 1. Trim; reject control characters, whitespace inside the scheme and over-long URLs.
  const url = input.trim();
  if (url.length === 0 || url.length > MAX_URL_LENGTH || CONTROL_CHARACTERS.test(url)) {
    return null;
  }
  const colon = url.indexOf(':');
  if (colon !== -1 && /\s/.test(url.slice(0, colon))) return null;

  // 3. Reject protocol-relative URLs (checked before the relative prefixes, which include "/").
  if (PROTOCOL_RELATIVE.test(url)) return null;

  // 2. Relative URLs allowed for this kind.
  if (RELATIVE_PREFIXES[kind].some((prefix) => url.startsWith(prefix))) return url;

  // 4–5. Absolute URLs: parse and check the normalised scheme against the allowlist.
  try {
    return ALLOWED_PROTOCOLS[kind].has(new URL(url).protocol.toLowerCase()) ? url : null;
  } catch {
    return null;
  }
}
