/** mulberry32: tiny seeded PRNG so randomized tests are reproducible without dependencies. */
export function createRandom(seed: number) {
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (maxExclusive: number): number => Math.floor(next() * maxExclusive);
  const pick = <T>(items: readonly T[]): T => {
    if (items.length === 0) throw new Error('pick() from empty list');
    return items[int(items.length)] as T;
  };
  const chance = (probability: number): boolean => next() < probability;
  return { next, int, pick, chance };
}

export type Random = ReturnType<typeof createRandom>;
