/** Keyboard drag stepping over `dropSlots` (SPEC §8.2, approved P6-D7). */

export type KeyStep = -1 | 1;

/** ↓/→ = next slot, ↑/← = previous slot; row Sections use the same linear order. */
export function keyStep(code: string): KeyStep | null {
  if (code === 'ArrowDown' || code === 'ArrowRight') return 1;
  if (code === 'ArrowUp' || code === 'ArrowLeft') return -1;
  return null;
}

/** Moves the cursor one slot, clamping at both ends. */
export function stepSlot(
  index: number,
  length: number,
  step: KeyStep,
): { index: number; atEdge: boolean } {
  const next = index + step;
  if (next < 0 || next >= length) return { index, atEdge: true };
  return { index: next, atEdge: false };
}
