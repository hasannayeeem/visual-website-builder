import type { z } from 'zod';
import type { ValidationIssue } from '../model/errors';
import { checkInvariants } from '../model/invariants';
import { PageDocumentSchema, RESERVED_NODE_IDS, type PageDocument } from '../model/schema';
import { err, ok, type Result } from '../result';
import { CURRENT_SCHEMA_VERSION, EnvelopeSchema } from './envelope';
import {
  MAX_ISSUES,
  formatPath,
  previewValue,
  toBoundedIssues,
  type LoadError,
  type MigrationError,
} from './errors';

/** Import size limit: 2 MB measured in UTF-8 bytes (SPEC §9.3, approved M1). */
export const IMPORT_MAX_BYTES = 2 * 1024 * 1024;

/** One migration step vN → vN+1. Receives input already validated against vN's schema. */
export type Migration = (document: unknown) => unknown;

/** Version configuration (approved P4-D1). Production: v1, no migrations. */
export type VersionConfig = {
  readonly currentVersion: number;
  readonly currentSchema: z.ZodType<PageDocument>;
  readonly legacySchemas: Readonly<Partial<Record<number, z.ZodType>>>;
  readonly migrations: Readonly<Partial<Record<number, Migration>>>;
};

export const PRODUCTION_VERSION_CONFIG: VersionConfig = {
  currentVersion: CURRENT_SCHEMA_VERSION,
  currentSchema: PageDocumentSchema,
  legacySchemas: {},
  migrations: {},
};

export type LoadOptions = {
  /** Byte limit, checked before parsing. Imports only; startup loads omit it. */
  readonly maxBytes?: number;
  readonly config?: VersionConfig;
};

export type LoadSuccess = { readonly document: PageDocument; readonly migratedFrom?: number };

const encoder = new TextEncoder();
export const utf8ByteLength = (text: string): number => encoder.encode(text).byteLength;

const PARSE_OPTIONS = { reportInput: true } as const;

/**
 * Zod silently skips a `"__proto__"` key in record schemas (it neither validates nor
 * reports it), so reserved node IDs used as `nodes` keys are rejected explicitly here
 * (SPEC §3.1, approved I-1). Own keys from JSON.parse are inspected; nothing is copied.
 */
function reservedNodeKeyIssues(document: unknown): ValidationIssue[] {
  if (typeof document !== 'object' || document === null || !Object.hasOwn(document, 'nodes')) {
    return [];
  }
  const nodes: unknown = (document as { nodes: unknown }).nodes;
  if (typeof nodes !== 'object' || nodes === null || Array.isArray(nodes)) return [];
  return Object.keys(nodes)
    .filter((key) => RESERVED_NODE_IDS.has(key))
    .map((key) => ({
      path: formatPath(['nodes', key]),
      message: `Reserved node ID (received ${previewValue(key)})`,
    }));
}

const migrationError = (
  fromVersion: number,
  step: number,
  issues: ValidationIssue[],
): MigrationError => ({
  kind: 'migration',
  message: `Could not migrate the document from version ${fromVersion}`,
  fromVersion,
  step,
  issues,
});

/** Step 4: validate against the legacy schema, then migrate step by step, validating each. */
function migrate(
  document: unknown,
  fromVersion: number,
  config: VersionConfig,
): Result<PageDocument, MigrationError> {
  const legacySchema = config.legacySchemas[fromVersion];
  if (!legacySchema) {
    return err(
      migrationError(fromVersion, fromVersion, [
        { path: '(root)', message: `No schema for version ${fromVersion}` },
      ]),
    );
  }
  const initial = legacySchema.safeParse(document, PARSE_OPTIONS);
  if (!initial.success)
    return err(migrationError(fromVersion, fromVersion, toBoundedIssues(initial.error)));

  /** Runs one step vN → vN+1 and validates the result against the given schema. */
  const runStep = <T>(
    version: number,
    input: unknown,
    target: z.ZodType<T> | undefined,
  ): Result<T, MigrationError> => {
    const step = config.migrations[version];
    if (!step) {
      return err(
        migrationError(fromVersion, version, [
          { path: '(root)', message: `No migration from version ${version}` },
        ]),
      );
    }
    if (!target) {
      return err(
        migrationError(fromVersion, version, [
          { path: '(root)', message: `No schema for version ${version + 1}` },
        ]),
      );
    }
    let migrated: unknown;
    try {
      migrated = step(input);
    } catch {
      // Corrupt data must never crash the app (NFR-9).
      return err(
        migrationError(fromVersion, version, [
          { path: '(root)', message: `Migration from version ${version} failed` },
        ]),
      );
    }
    const parsed = target.safeParse(migrated, PARSE_OPTIONS);
    return parsed.success
      ? ok(parsed.data)
      : err(migrationError(fromVersion, version, toBoundedIssues(parsed.error)));
  };

  // Intermediate steps validate against legacy schemas; the last step against the current one.
  let data: unknown = initial.data;
  const lastStep = config.currentVersion - 1;
  for (let version = fromVersion; version < lastStep; version++) {
    const next = runStep(version, data, config.legacySchemas[version + 1]);
    if (!next.ok) return next;
    data = next.value;
  }
  return runStep(lastStep, data, config.currentSchema);
}

/**
 * Validation pipeline shared by startup load and JSON import (SPEC §9.3), steps 1–7
 * in order. Pure: never touches storage or the store.
 */
export function loadDocumentFromText(
  raw: string,
  options: LoadOptions = {},
): Result<LoadSuccess, LoadError> {
  const config = options.config ?? PRODUCTION_VERSION_CONFIG;

  // Step 1: size (imports only), then safe parse.
  if (options.maxBytes !== undefined) {
    const bytes = utf8ByteLength(raw);
    if (bytes > options.maxBytes) {
      return err({
        kind: 'tooLarge',
        message: `The file is ${bytes} bytes; the limit is ${options.maxBytes} bytes`,
        bytes,
        maxBytes: options.maxBytes,
      });
    }
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return err({ kind: 'parse', message: 'The data is not valid JSON' });
  }

  // Step 2: envelope.
  const envelope = EnvelopeSchema.safeParse(parsed, PARSE_OPTIONS);
  if (!envelope.success) {
    return err({
      kind: 'envelope',
      message: 'The data is not a saved page',
      issues: toBoundedIssues(envelope.error),
    });
  }
  const { schemaVersion, document } = envelope.data;

  // Step 3: never migrate down or accept unknown future versions.
  if (schemaVersion > config.currentVersion) {
    return err({
      kind: 'unsupportedVersion',
      message: `The page was saved by a newer version (schema ${schemaVersion}); this app supports schema ${config.currentVersion}`,
      version: schemaVersion,
      supported: config.currentVersion,
    });
  }

  const reserved = reservedNodeKeyIssues(document);
  if (reserved.length > 0) {
    return err({ kind: 'schema', message: 'The page contains invalid data', issues: reserved });
  }

  // Steps 4–5: migrate older versions, or validate the current version.
  let current: PageDocument;
  let migratedFrom: number | undefined;
  if (schemaVersion < config.currentVersion) {
    const migrated = migrate(document, schemaVersion, config);
    if (!migrated.ok) return migrated;
    current = migrated.value;
    migratedFrom = schemaVersion;
  } else {
    const result = config.currentSchema.safeParse(document, PARSE_OPTIONS);
    if (!result.success) {
      return err({
        kind: 'schema',
        message: 'The page contains invalid data',
        issues: toBoundedIssues(result.error),
      });
    }
    current = result.data;
  }

  // Step 6: structural invariants (duplicate IDs, orphans, nesting, …).
  const violations = checkInvariants(current);
  if (violations.length > 0) {
    return err({
      kind: 'invariant',
      message: 'The page structure is invalid',
      violations: violations.slice(0, MAX_ISSUES),
    });
  }

  // Step 7: accept.
  return ok(
    migratedFrom === undefined ? { document: current } : { document: current, migratedFrom },
  );
}
