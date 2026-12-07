import { z } from 'zod';
import type { PageDocument } from '../model/schema';

/** Production document schema version (SPEC §9.2, P4-D1). */
export const CURRENT_SCHEMA_VERSION = 1;

/**
 * Version envelope (SPEC §9.2). Non-strict: unknown envelope fields are dropped (M2).
 * The document inside is validated separately against the strict schemas.
 */
export const EnvelopeSchema = z.object({
  schemaVersion: z.number().int().min(1),
  savedAt: z.string().optional(),
  document: z.unknown(),
});
export type Envelope = z.infer<typeof EnvelopeSchema>;

/** ISO 8601 UTC timestamp for an injected clock value. */
export const isoTimestamp = (ms: number): string => new Date(ms).toISOString();

/** Pretty-printed persisted envelope (SPEC §9.7). */
export function serializeEnvelope(document: PageDocument, savedAt: string): string {
  return JSON.stringify({ schemaVersion: CURRENT_SCHEMA_VERSION, savedAt, document }, null, 2);
}

const SLUG_MAX = 50;

function slugify(title: string): string {
  const slug = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, SLUG_MAX)
    .replace(/-+$/, '');
  return slug || 'page';
}

const pad = (n: number): string => String(n).padStart(2, '0');

/**
 * `<slug>-<yyyyMMdd-HHmm>.<ext>` with a UTC timestamp and filesystem-safe slug (M3). JSON export
 * uses the default; HTML export passes `'html'` (P8-D8).
 */
export function exportFileName(
  title: string,
  nowMs: number,
  extension: 'json' | 'html' = 'json',
): string {
  const d = new Date(nowMs);
  const stamp = `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}`;
  return `${slugify(title)}-${stamp}.${extension}`;
}
