import type { Clock } from '@/core/ids';

/** Production clock (P3-D4): wall-clock milliseconds. */
export const systemClock: Clock = { now: () => Date.now() };
