import { describe, expect, it } from 'vitest';
import { NodeIdSchema } from '@/core/model/schema';
import { createRandomIdGenerator } from './ids';

describe('createRandomIdGenerator (P3-D4 production IDs)', () => {
  it('produces unique IDs that satisfy the node ID rules (SPEC §3.1)', () => {
    const ids = createRandomIdGenerator();
    const generated = Array.from({ length: 200 }, () => ids.next());
    expect(new Set(generated).size).toBe(200);
    for (const id of generated) expect(NodeIdSchema.safeParse(id).success).toBe(true);
  });

  it('uses the injected source of randomness', () => {
    const ids = createRandomIdGenerator(() => 'fixed-id');
    expect(ids.next()).toBe('fixed-id');
  });
});
