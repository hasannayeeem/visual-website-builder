import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { buildDoc } from '../model/__fixtures__/builders';
import { deepEqual } from '../model/equality';
import { createNode, createSectionNode } from '../model/factory';
import { PageDocumentSchema, type PageDocument } from '../model/schema';
import { serializeEnvelope } from './envelope';
import type { LoadError } from './errors';
import {
  IMPORT_MAX_BYTES,
  PRODUCTION_VERSION_CONFIG,
  loadDocumentFromText,
  utf8ByteLength,
  type VersionConfig,
} from './pipeline';

const doc: PageDocument = buildDoc([
  {
    id: 's1',
    children: [
      { id: 'h1', type: 'heading' },
      { id: 't1', type: 'text' },
    ],
  },
  { id: 's2', children: [{ id: 'b1', type: 'button' }] },
]);

const envelope = (document: unknown, schemaVersion: unknown = 1, extra: object = {}): string =>
  JSON.stringify({ schemaVersion, savedAt: '2026-12-02T00:00:00.000Z', document, ...extra });

const failure = (raw: string, options?: Parameters<typeof loadDocumentFromText>[1]): LoadError => {
  const result = loadDocumentFromText(raw, options);
  if (result.ok) throw new Error('expected the pipeline to fail');
  return result.error;
};

/** JSON text for a document with one raw node-record entry or field replaced. */
const withRaw = (mutate: (d: Record<string, unknown>) => void): string => {
  const copy = structuredClone(doc) as unknown as Record<string, unknown>;
  mutate(copy);
  return envelope(copy);
};

describe('successful load', () => {
  it('accepts a valid envelope and returns the document (step 7)', () => {
    const result = loadDocumentFromText(serializeEnvelope(doc, '2026-12-02T00:00:00.000Z'));
    expect(result).toEqual({ ok: true, value: { document: doc } });
  });

  it('export → import round trip yields a deep-equal document', () => {
    const result = loadDocumentFromText(serializeEnvelope(doc, 'x'));
    expect(result.ok && deepEqual(result.value.document, doc)).toBe(true);
  });

  it('the production config is version 1 with no migrations (P4-D1)', () => {
    expect(PRODUCTION_VERSION_CONFIG.currentVersion).toBe(1);
    expect(PRODUCTION_VERSION_CONFIG.migrations).toEqual({});
    expect(PRODUCTION_VERSION_CONFIG.legacySchemas).toEqual({});
  });
});

describe('step 1: parse and size', () => {
  it.each(['', '{', 'undefined', '{"a":}', "{'a':1}", 'NaN'])(
    'rejects malformed JSON %j',
    (raw) => {
      expect(failure(raw)).toMatchObject({ kind: 'parse' });
    },
  );

  describe('utf8ByteLength', () => {
    it.each([
      ['a', 1],
      ['é', 2],
      ['€', 3],
      ['😀', 4],
      ['a€😀', 8],
    ])('%s is %i bytes', (text, bytes) => {
      expect(utf8ByteLength(text)).toBe(bytes);
    });
  });

  it('IMPORT_MAX_BYTES is 2 MB', () => {
    expect(IMPORT_MAX_BYTES).toBe(2 * 1024 * 1024);
  });

  /** A valid envelope padded (via an ignored envelope field) to exactly `bytes` UTF-8 bytes. */
  const padded = (bytes: number, fill: string): string => {
    const base = envelope(doc, 1, { pad: '' });
    const fillBytes = utf8ByteLength(fill);
    const room = bytes - utf8ByteLength(base);
    const count = Math.floor(room / fillBytes);
    const raw = envelope(doc, 1, {
      pad: fill.repeat(count) + 'a'.repeat(room - count * fillBytes),
    });
    expect(utf8ByteLength(raw)).toBe(bytes);
    return raw;
  };

  it('accepts exactly the 2 MB limit and rejects one byte over (ASCII)', () => {
    expect(
      loadDocumentFromText(padded(IMPORT_MAX_BYTES, 'a'), { maxBytes: IMPORT_MAX_BYTES }).ok,
    ).toBe(true);
    expect(failure(padded(IMPORT_MAX_BYTES + 1, 'a'), { maxBytes: IMPORT_MAX_BYTES })).toEqual({
      kind: 'tooLarge',
      message: expect.any(String),
      bytes: IMPORT_MAX_BYTES + 1,
      maxBytes: IMPORT_MAX_BYTES,
    });
  });

  it.each(['é', '€', '😀'])('measures UTF-8 bytes, not string length, with %s', (fill) => {
    const raw = padded(10_000, fill);
    expect(raw.length).toBeLessThan(10_000); // multibyte: fewer UTF-16 units than bytes
    expect(loadDocumentFromText(raw, { maxBytes: 10_000 }).ok).toBe(true);
    expect(failure(raw, { maxBytes: 9_999 })).toMatchObject({ kind: 'tooLarge', bytes: 10_000 });
  });

  it('checks the size before parsing', () => {
    expect(failure('{'.repeat(20), { maxBytes: 10 })).toMatchObject({ kind: 'tooLarge' });
  });

  it('applies no size limit when maxBytes is omitted (startup load; known limitation)', () => {
    expect(loadDocumentFromText(padded(IMPORT_MAX_BYTES + 1, 'a')).ok).toBe(true);
  });
});

describe('step 2: envelope', () => {
  it.each([
    ['a number', '123'],
    ['an array', '[1]'],
    ['null', 'null'],
    ['missing schemaVersion', JSON.stringify({ document: doc })],
    ['schemaVersion 0', envelope(doc, 0)],
    ['non-integer schemaVersion', envelope(doc, 1.5)],
    ['string schemaVersion', envelope(doc, '1')],
    ['missing document', JSON.stringify({ schemaVersion: 1 })],
  ])('rejects %s', (_label, raw) => {
    expect(failure(raw)).toMatchObject({ kind: 'envelope' });
  });

  it('ignores unknown envelope fields, including "__proto__", without prototype pollution', () => {
    const raw = `{"schemaVersion":1,"extra":true,"__proto__":{"polluted":true},"document":${JSON.stringify(doc)}}`;
    expect(loadDocumentFromText(raw).ok).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
});

describe('step 3: unsupported future versions', () => {
  it.each([2, 3, 999])('rejects schemaVersion %i', (version) => {
    expect(failure(envelope(doc, version))).toEqual({
      kind: 'unsupportedVersion',
      message: expect.stringContaining(String(version)),
      version,
      supported: 1,
    });
  });

  it('rejects a future version even if the document would be valid, before any validation', () => {
    expect(failure(envelope({ not: 'a document' }, 2))).toMatchObject({
      kind: 'unsupportedVersion',
    });
  });
});

describe('step 5: schema', () => {
  const issuePaths = (raw: string) => {
    const error = failure(raw);
    if (error.kind !== 'schema') throw new Error(`expected schema error, got ${error.kind}`);
    return error.issues.map((issue) => issue.path);
  };

  it('rejects an unknown component type', () => {
    const raw = withRaw((d) => {
      (d.nodes as Record<string, unknown>).t1 = { id: 't1', type: 'video', props: {} };
    });
    expect(failure(raw)).toMatchObject({ kind: 'schema' });
  });

  it('rejects invalid component properties with the full path', () => {
    const raw = withRaw((d) => {
      const node = (d.nodes as Record<string, { props: { style: Record<string, unknown> } }>).t1!;
      node.props.style.color = 'red';
    });
    expect(issuePaths(raw)).toContain('nodes.t1.props.style.color');
  });

  it('rejects missing page settings and unknown document keys', () => {
    expect(failure(withRaw((d) => delete d.page))).toMatchObject({ kind: 'schema' });
    expect(failure(withRaw((d) => (d.version = 2)))).toMatchObject({ kind: 'schema' });
  });

  it.each([
    ['an array', []],
    ['a number', 5],
    ['null', null],
  ])('rejects `nodes` that is %s', (_label, nodes) => {
    expect(failure(withRaw((d) => (d.nodes = nodes)))).toMatchObject({ kind: 'schema' });
  });

  it.each([
    ['a number', 5],
    ['a string', 'doc'],
    ['an array', []],
  ])('rejects a document that is %s', (_label, document) => {
    expect(failure(envelope(document))).toMatchObject({ kind: 'schema' });
  });

  describe('node ID rules on import (SPEC §3.1, approved I-1)', () => {
    const BAD_IDS = [
      'bad id',
      'a/b',
      '<x>',
      'x'.repeat(129),
      '__proto__',
      'constructor',
      'prototype',
    ];

    const messagesFor = (raw: string) => {
      const error = failure(raw);
      expect(error.kind).toBe('schema');
      return error.kind === 'schema'
        ? error.issues.map((i) => `${i.path} ${i.message}`).join('\n')
        : '';
    };

    it.each(BAD_IDS)('rejects %j as a node record key, naming it', (badId) => {
      const raw = `{"schemaVersion":1,"document":{"page":${JSON.stringify(doc.page)},"rootIds":[],"nodes":{${JSON.stringify(badId)}:${JSON.stringify(createNode('text', 't9'))}}}}`;
      expect(messagesFor(raw)).toContain(badId.slice(0, 60));
    });

    it.each(BAD_IDS)('rejects %j as a node id field', (badId) => {
      const raw = withRaw((d) => {
        (d.nodes as Record<string, { id: string }>).t1!.id = badId;
      });
      expect(messagesFor(raw)).toContain('nodes.t1.id');
    });

    it.each(BAD_IDS)('rejects %j in rootIds, naming it', (badId) => {
      const raw = withRaw((d) => {
        d.rootIds = [badId];
      });
      const messages = messagesFor(raw);
      expect(messages).toContain('rootIds.0');
      expect(messages).toContain(JSON.stringify(badId.slice(0, 60)).slice(0, 20));
    });

    it.each(BAD_IDS)('rejects %j in a children list', (badId) => {
      const raw = withRaw((d) => {
        (d.nodes as Record<string, { children: string[] }>).s2!.children = [badId];
      });
      expect(messagesFor(raw)).toContain('nodes.s2.children.0');
    });

    it('does not rewrite or repair IDs', () => {
      const raw = withRaw((d) => {
        d.rootIds = ['s 1'];
      });
      expect(loadDocumentFromText(raw).ok).toBe(false);
    });
  });

  describe('dangerous keys (no prototype pollution)', () => {
    it.each([
      ['document', (inner: string) => `{"__proto__":{"polluted":true},${inner.slice(1)}`],
      [
        'page',
        (inner: string) => inner.replace('"page":{', '"page":{"__proto__":{"polluted":true},'),
      ],
      [
        'props',
        (inner: string) => inner.replace('"props":{', '"props":{"constructor":{"polluted":true},'),
      ],
      [
        'style',
        (inner: string) => inner.replace('"style":{', '"style":{"prototype":{"polluted":true},'),
      ],
    ])('rejects a dangerous key in %s', (_label, inject) => {
      const raw = `{"schemaVersion":1,"document":${inject(JSON.stringify(doc))}}`;
      expect(failure(raw)).toMatchObject({ kind: 'schema' });
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
      expect(Object.prototype).not.toHaveProperty('polluted');
    });
  });
});

describe('step 6: invariants (duplicate IDs and structural violations)', () => {
  const invariantCodes = (raw: string) => {
    const error = failure(raw);
    if (error.kind !== 'invariant') throw new Error(`expected invariant error, got ${error.kind}`);
    return error.violations.map((v) => v.code);
  };

  it.each([
    [
      'duplicate ID in rootIds',
      (d: Record<string, unknown>) => (d.rootIds = ['s1', 's2', 's1']),
      'I4_DUPLICATE_ROOT',
    ],
    [
      'duplicate ID in children',
      (d: Record<string, unknown>) =>
        ((d.nodes as Record<string, { children: string[] }>).s1!.children = ['h1', 't1', 'h1']),
      'I4_DUPLICATE_CHILD',
    ],
    [
      'record key / id mismatch',
      (d: Record<string, unknown>) => ((d.nodes as Record<string, { id: string }>).t1!.id = 'tX'),
      'I5_KEY_MISMATCH',
    ],
    [
      'orphan node',
      (d: Record<string, unknown>) =>
        ((d.nodes as Record<string, unknown>).o1 = createNode('text', 'o1')),
      'I3_ORPHAN',
    ],
    [
      'nested section',
      (d: Record<string, unknown>) => {
        (d.nodes as Record<string, unknown>).s1 = createSectionNode('s1', ['h1', 't1', 's2']);
        d.rootIds = ['s1'];
      },
      'I2_CHILD_IS_SECTION',
    ],
    [
      'leaf at the root',
      (d: Record<string, unknown>) => (d.rootIds = ['s1', 's2', 'b1']),
      'I1_ROOT_NOT_SECTION',
    ],
    [
      'missing child',
      (d: Record<string, unknown>) =>
        ((d.nodes as Record<string, { children: string[] }>).s2!.children = ['ghost']),
      'I2_CHILD_MISSING',
    ],
  ])('rejects %s', (_label, mutate, code) => {
    expect(invariantCodes(withRaw(mutate))).toContain(code);
  });
});

describe('duplicate raw JSON object keys (documented JSON.parse limitation, M4)', () => {
  it('JSON.parse keeps the last duplicate key; the pipeline does not detect it', () => {
    const first = JSON.stringify(createNode('text', 't1'));
    const last = JSON.stringify({
      ...createNode('text', 't1'),
      props: { ...createNode('text', 't1').props, text: 'LAST' },
    });
    const nodesJson = JSON.stringify(doc.nodes).slice(1, -1);
    const raw = `{"schemaVersion":1,"document":{"page":${JSON.stringify(doc.page)},"rootIds":${JSON.stringify(doc.rootIds)},"nodes":{${nodesJson},"t1":${first},"t1":${last}}}}`;
    const result = loadDocumentFromText(raw);
    expect(result.ok).toBe(true);
    if (result.ok)
      expect((result.value.document.nodes.t1?.props as { text: string }).text).toBe('LAST');
  });
});

describe('step 4: migrations, proven with a hypothetical v2 config (P4-D1)', () => {
  // Hypothetical legacy v1: page settings without `lang`. "Current" v2 is today's schema.
  const LegacyV1Schema = z.object({
    page: z.strictObject({ title: z.string(), description: z.string() }),
    rootIds: z.array(z.string()),
    nodes: z.record(z.string(), z.unknown()),
  });
  const addLang = (input: unknown) => {
    const legacy = input as z.infer<typeof LegacyV1Schema>;
    return { ...legacy, page: { ...legacy.page, lang: 'en' } };
  };
  const V2: VersionConfig = {
    currentVersion: 2,
    currentSchema: PageDocumentSchema,
    legacySchemas: { 1: LegacyV1Schema },
    migrations: { 1: addLang },
  };
  const legacyDoc = { ...doc, page: { title: 'Old', description: '' } };

  it('migrates v1 → v2 and validates the result', () => {
    const result = loadDocumentFromText(envelope(legacyDoc, 1), { config: V2 });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.migratedFrom).toBe(1);
    expect(result.value.document.page).toEqual({ title: 'Old', description: '', lang: 'en' });
  });

  it('loads current-version documents without migrating', () => {
    const result = loadDocumentFromText(envelope(doc, 2), { config: V2 });
    expect(result).toEqual({ ok: true, value: { document: doc } });
  });

  it('rejects versions newer than the configured current version', () => {
    expect(failure(envelope(doc, 3), { config: V2 })).toMatchObject({
      kind: 'unsupportedVersion',
      supported: 2,
    });
  });

  it('applies step migrations in order across several versions', () => {
    const calls: string[] = [];
    const V3: VersionConfig = {
      currentVersion: 3,
      currentSchema: PageDocumentSchema,
      // Loose at both levels so the hypothetical v2 schema keeps fields it doesn't name.
      legacySchemas: {
        1: LegacyV1Schema,
        2: z.looseObject({ page: z.looseObject({ lang: z.string() }) }),
      },
      migrations: {
        1: (d) => (calls.push('1→2'), addLang(d)),
        2: (d) => (calls.push('2→3'), d),
      },
    };
    expect(loadDocumentFromText(envelope(legacyDoc, 1), { config: V3 }).ok).toBe(true);
    expect(calls).toEqual(['1→2', '2→3']);
  });

  describe('multi-step chain failures (v1 → v2 → v3)', () => {
    const V3base: VersionConfig = {
      currentVersion: 3,
      currentSchema: PageDocumentSchema,
      legacySchemas: {
        1: LegacyV1Schema,
        2: z.looseObject({ page: z.looseObject({ lang: z.string() }) }),
      },
      migrations: { 1: addLang, 2: (d) => d },
    };

    it('reports a misconfigured chain (no schema for an intermediate version) at that step', () => {
      const config: VersionConfig = { ...V3base, legacySchemas: { 1: LegacyV1Schema } };
      expect(failure(envelope(legacyDoc, 1), { config })).toMatchObject({
        kind: 'migration',
        fromVersion: 1,
        step: 1,
        issues: [{ message: 'No schema for version 2' }],
      });
    });

    it('reports intermediate output that fails the intermediate schema at that step', () => {
      const config: VersionConfig = {
        ...V3base,
        migrations: { ...V3base.migrations, 1: (d) => d },
      };
      expect(failure(envelope(legacyDoc, 1), { config })).toMatchObject({
        kind: 'migration',
        fromVersion: 1,
        step: 1,
      });
    });

    it('reports a failing later step with its own step number', () => {
      const config: VersionConfig = {
        ...V3base,
        migrations: { ...V3base.migrations, 2: () => ({}) },
      };
      expect(failure(envelope(legacyDoc, 1), { config })).toMatchObject({
        kind: 'migration',
        step: 2,
      });
    });
  });

  it.each([
    ['input invalid for its own version', envelope({ page: {} }, 1), V2, 1],
    [
      'migration output invalid for the target version',
      envelope(legacyDoc, 1),
      { ...V2, migrations: { 1: () => ({ broken: true }) } },
      1,
    ],
    [
      'a migration that throws',
      envelope(legacyDoc, 1),
      {
        ...V2,
        migrations: {
          1: () => {
            throw new Error('boom');
          },
        },
      },
      1,
    ],
    ['a missing migration step', envelope(legacyDoc, 1), { ...V2, migrations: {} }, 1],
    ['a missing legacy schema', envelope(legacyDoc, 1), { ...V2, legacySchemas: {} }, 1],
  ] as const)('reports a migration error for %s', (_label, raw, config, step) => {
    expect(failure(raw, { config })).toMatchObject({ kind: 'migration', fromVersion: 1, step });
  });

  it('still enforces invariants after migration', () => {
    const broken = { ...legacyDoc, rootIds: ['s1', 's1'] };
    expect(failure(envelope(broken, 1), { config: V2 })).toMatchObject({ kind: 'invariant' });
  });
});
