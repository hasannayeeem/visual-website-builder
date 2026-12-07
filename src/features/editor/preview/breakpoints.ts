import type { Breakpoint } from '@/state/editorStore';

/** Canvas frame widths (SPEC §10.1). Preview only: the document has no per-breakpoint styles. */
const WIDTHS: Record<Breakpoint, { label: string; width: number }> = {
  desktop: { label: 'Desktop', width: 1280 },
  tablet: { label: 'Tablet', width: 768 },
  mobile: { label: 'Mobile', width: 375 },
};

export const BREAKPOINTS = (['desktop', 'tablet', 'mobile'] as const).map((id) => ({
  id,
  ...WIDTHS[id],
}));

export const frameWidth = (breakpoint: Breakpoint): number => WIDTHS[breakpoint].width;
