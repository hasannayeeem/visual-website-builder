import type { IdGenerator } from '@/core/ids';

/** Production node IDs: RFC 4122 v4 UUIDs, which satisfy NODE_ID_PATTERN (SPEC §3.1). */
export function createRandomIdGenerator(
  randomUUID: () => string = () => crypto.randomUUID(),
): IdGenerator {
  return { next: randomUUID };
}
