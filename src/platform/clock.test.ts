import { afterEach, describe, expect, it, vi } from 'vitest';
import { systemClock } from './clock';

afterEach(() => {
  vi.useRealTimers();
});

describe('systemClock (P3-D4 production clock)', () => {
  it('reports the current time in milliseconds', () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 11, 7, 10, 0, 0));
    expect(systemClock.now()).toBe(Date.UTC(2026, 11, 7, 10, 0, 0));
    vi.advanceTimersByTime(1500);
    expect(systemClock.now()).toBe(Date.UTC(2026, 11, 7, 10, 0, 1, 500));
  });
});
