import { describe, expect, it } from 'vitest';
import { buildDoc } from '../model/__fixtures__/builders';
import {
  CURRENT_SCHEMA_VERSION,
  EnvelopeSchema,
  exportFileName,
  isoTimestamp,
  serializeEnvelope,
} from './envelope';

const doc = buildDoc([{ id: 's1', children: [{ id: 't1', type: 'text' }] }]);
const NOW = Date.UTC(2026, 11, 2, 9, 5, 7, 123); // 2026-12-02T09:05:07.123Z

describe('envelope', () => {
  it('production schema version is 1 (P4-D1)', () => {
    expect(CURRENT_SCHEMA_VERSION).toBe(1);
  });

  it('serializes a pretty-printed envelope with version, savedAt and document', () => {
    const text = serializeEnvelope(doc, isoTimestamp(NOW));
    expect(text).toContain('\n  "schemaVersion": 1');
    expect(JSON.parse(text)).toEqual({
      schemaVersion: 1,
      savedAt: '2026-12-02T09:05:07.123Z',
      document: doc,
    });
  });

  describe('EnvelopeSchema (non-strict envelope, M2)', () => {
    it('accepts a minimal envelope and drops unknown envelope fields', () => {
      const result = EnvelopeSchema.safeParse({ schemaVersion: 1, document: {}, extra: 'x' });
      expect(result.success).toBe(true);
      expect(result.data).toEqual({ schemaVersion: 1, document: {} });
    });

    it.each([
      ['missing schemaVersion', { document: {} }],
      ['schemaVersion 0', { schemaVersion: 0, document: {} }],
      ['negative schemaVersion', { schemaVersion: -1, document: {} }],
      ['non-integer schemaVersion', { schemaVersion: 1.5, document: {} }],
      ['string schemaVersion', { schemaVersion: '1', document: {} }],
      ['missing document', { schemaVersion: 1 }],
      ['non-string savedAt', { schemaVersion: 1, savedAt: 5, document: {} }],
      ['an array', [1]],
      ['null', null],
    ])('rejects %s', (_label, value) => {
      expect(EnvelopeSchema.safeParse(value).success).toBe(false);
    });
  });
});

describe('exportFileName (UTC, filesystem-safe, M3)', () => {
  it('uses the slugified title and a UTC yyyyMMdd-HHmm timestamp', () => {
    expect(exportFileName('My Landing Page', NOW)).toBe('my-landing-page-20261202-0905.json');
  });

  it('uses the requested extension for HTML export (P8-D8); JSON stays the default', () => {
    expect(exportFileName('My Landing Page', NOW, 'html')).toBe(
      'my-landing-page-20261202-0905.html',
    );
    expect(exportFileName('My Landing Page', NOW, 'json')).toBe(
      'my-landing-page-20261202-0905.json',
    );
  });

  it('is independent of the local time zone (UTC midnight boundary)', () => {
    expect(exportFileName('x', Date.UTC(2026, 0, 1, 0, 0))).toBe('x-20260101-0000.json');
    expect(exportFileName('x', Date.UTC(2025, 11, 31, 23, 59))).toBe('x-20251231-2359.json');
  });

  it.each([
    ['', 'page'],
    ['   ', 'page'],
    ['!!!', 'page'],
    ['Café Déjà Vu', 'cafe-deja-vu'],
    ['../../etc/passwd', 'etc-passwd'],
    ['CON:<>|?*"\\/', 'con'],
    ['a‮b\u0000c', 'a-b-c'],
    ['日本語のページ', 'page'],
    ['--Leading and trailing--', 'leading-and-trailing'],
  ])('slugifies %j as %s', (title, slug) => {
    expect(exportFileName(title, NOW)).toBe(`${slug}-20261202-0905.json`);
  });

  it('caps the slug at 50 characters without a trailing hyphen', () => {
    const name = exportFileName(`${'a'.repeat(49)} bcdef`, NOW);
    expect(name).toBe(`${'a'.repeat(49)}-20261202-0905.json`);
    expect(exportFileName('x'.repeat(300), NOW)).toBe(`${'x'.repeat(50)}-20261202-0905.json`);
  });

  it('only ever contains filesystem-safe characters', () => {
    for (const title of ['A/B\\C:D*E?F"G<H>I|J', '\u0000\u001f', 'émoji 🎉 title']) {
      expect(exportFileName(title, NOW)).toMatch(/^[a-z0-9-]+-\d{8}-\d{4}\.json$/);
    }
  });
});
