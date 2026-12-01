/**
 * Injected dependencies that keep core deterministic (AGENTS.md §6).
 * Production implementations (crypto.randomUUID, Date.now) live outside core.
 */
export interface IdGenerator {
  next(): string;
}

export interface Clock {
  now(): number;
}
